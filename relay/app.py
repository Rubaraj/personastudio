"""PersonaStudio voice relay.

Runs on Amazon Bedrock AgentCore Runtime (us-east-1), or on a laptop for development. The
employee's browser opens a WebSocket here; the relay trades the call's one-time ticket with
the app for the persona's details, opens a Nova Sonic speech-to-speech stream, and passes
audio both ways. The persona's hidden instructions only travel app -> relay -> Sonic.

Browser -> relay: binary frames of 16 kHz 16-bit mono PCM (the microphone), and JSON text
  frames {"type": "end"} to hang up, or {"type": "say", "text": ...} to type a line.
Relay -> browser: binary frames of 24 kHz 16-bit mono PCM (the persona's voice), and JSON:
  {"type": "ready", "secondsLeft"}            the call is connected
  {"type": "caption", "speaker", "text"}      what was just said, for live captions
  {"type": "clear"}                           stop playing queued audio (interrupted)
  {"type": "ended", "reason"}                 the call is over: "time", "hangup" or "error"
  {"type": "error", "message"}                something went wrong (no details leak out)
"""

import asyncio
import base64
import json
import logging
import os
import time
import uuid

import httpx
from bedrock_agentcore import BedrockAgentCoreApp
from starlette.websockets import WebSocket, WebSocketDisconnect, WebSocketState

from leak_guard import LeakChecker

try:  # A laptop run reads relay/.env.local; on AgentCore the settings are environment variables.
    from pathlib import Path

    for line in (Path(__file__).parent / ".env.local").read_text(encoding="utf-8").splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())
except FileNotFoundError:
    pass

from aws_sdk_bedrock_runtime.aio.client import AsyncBedrockRuntimeClient  # noqa: E402
from aws_sdk_bedrock_runtime.aio.config import AsyncBedrockRuntimeConfig  # noqa: E402
from aws_sdk_bedrock_runtime.models import (  # noqa: E402
    BidirectionalInputPayloadPart,
    InvokeModelWithBidirectionalStreamInputChunk,
    InvokeModelWithBidirectionalStreamOperationInput,
)
from smithy_http.aio.crt import AWSCRTHTTPClient  # noqa: E402
from smithy_aws_core.identity.components import AWSCredentialsIdentity  # noqa: E402

log = logging.getLogger("relay")
logging.basicConfig(level=logging.INFO)

APP_URL = os.environ.get("APP_URL", "http://localhost:3000").rstrip("/")
MODEL_ID = os.environ.get("SONIC_MODEL_ID", "amazon.nova-2-5-sonic")
REGION = os.environ.get("SONIC_REGION", "us-east-1")
LOCAL = os.environ.get("RELAY_LOCAL") == "1"
TICKET_HEADER = "X-Amzn-Bedrock-AgentCore-Runtime-Custom-Ticket"
MAX_FRAME = 16_000  # bytes of audio per frame to the browser (AgentCore allows 32 KB)
MAX_MIC_FRAME = 32_000
WRAP_UP_BEFORE = 30  # seconds before the end, the persona is asked to wrap up

app = BedrockAgentCoreApp()

_secret_cache: dict[str, str] = {}


def relay_secret() -> str:
    """The shared secret for the app's /api/relay endpoints. On AWS it comes from Secrets
    Manager (read once per container); on a laptop from relay/.env.local."""
    if os.environ.get("RELAY_SECRET"):
        return os.environ["RELAY_SECRET"]
    arn = os.environ["RELAY_SECRET_ARN"]
    if arn not in _secret_cache:
        import boto3

        sm = boto3.client("secretsmanager", region_name=REGION)
        _secret_cache[arn] = sm.get_secret_value(SecretId=arn)["SecretString"]
    return _secret_cache[arn]


class BotoCredentials:
    """Hands boto3's credentials to the Sonic SDK. boto3 finds the AgentCore execution role
    (and refreshes it); the newer SDK's default chain can't, and would wait forever."""

    def __init__(self):
        import boto3

        self._creds = boto3.Session().get_credentials()

    async def get_identity(self, *, properties=None) -> AWSCredentialsIdentity:
        if self._creds is None:
            raise RuntimeError("no AWS credentials found")
        c = await asyncio.to_thread(self._creds.get_frozen_credentials)
        return AWSCredentialsIdentity(access_key_id=c.access_key, secret_access_key=c.secret_key,
                                      session_token=c.token)


_boto_credentials: BotoCredentials | None = None


def boto_credentials() -> BotoCredentials:
    global _boto_credentials
    if _boto_credentials is None:
        _boto_credentials = BotoCredentials()
    return _boto_credentials


def _ev(body: dict) -> InvokeModelWithBidirectionalStreamInputChunk:
    return InvokeModelWithBidirectionalStreamInputChunk(
        value=BidirectionalInputPayloadPart(bytes_=json.dumps({"event": body}).encode())
    )


class Call:
    """One voice call: the browser socket, the Sonic stream, and the transcript."""

    def __init__(self, ws: WebSocket, http: httpx.AsyncClient, claim: dict):
        # How long a pause ends the employee's turn: set by the persona's difficulty (claim).
        turn_taking = str(claim.get("turnTaking", "MEDIUM")).upper()
        self.turn_taking = turn_taking if turn_taking in ("HIGH", "MEDIUM", "LOW") else "MEDIUM"
        self.ws = ws
        self.http = http
        self.claim = claim
        self.session_id = claim["sessionId"]
        self.guard = LeakChecker(claim["guard"]["personaName"], claim["guard"]["instructions"])
        self.prompt = str(uuid.uuid4())
        self.audio_name = str(uuid.uuid4())
        self.stream = None
        self.closed = asyncio.Event()
        self.end_reason = "hangup"
        self.started = time.monotonic()
        self.usage = {}  # Nova Sonic's running token totals, logged when the call ends
        self.lines: asyncio.Queue = asyncio.Queue()  # (speaker, text) to save, in order
        # The persona's current reply: speculative text (before its audio, for the guard and
        # captions), final text (what was actually spoken, for the transcript).
        self.role = None
        self.stage = None
        self.reply_draft = ""
        self.blocked = False
        self.buffer_speaker = None
        self.buffer: list[str] = []
        self.send_lock = asyncio.Lock()

    # -- browser --------------------------------------------------------------------------

    async def to_browser(self, message: dict | bytes):
        if self.ws.client_state != WebSocketState.CONNECTED:
            return
        try:
            async with self.send_lock:
                if isinstance(message, bytes):
                    await self.ws.send_bytes(message)
                else:
                    await self.ws.send_text(json.dumps(message))
        except Exception:
            self.closed.set()

    # -- Sonic ----------------------------------------------------------------------------

    async def send(self, body: dict):
        await self.stream.input_stream.send(_ev(body))

    async def text_block(self, role: str, text: str, interactive: bool):
        name = str(uuid.uuid4())
        await self.send({"contentStart": {"promptName": self.prompt, "contentName": name, "type": "TEXT",
                                          "interactive": interactive, "role": role,
                                          "textInputConfiguration": {"mediaType": "text/plain"}}})
        await self.send({"textInput": {"promptName": self.prompt, "contentName": name, "content": text}})
        await self.send({"contentEnd": {"promptName": self.prompt, "contentName": name}})

    async def open_sonic(self):
        cfg = AsyncBedrockRuntimeConfig.resolve(region=REGION, transport=AWSCRTHTTPClient(),
                                                aws_credentials_identity_resolver=boto_credentials())
        if asyncio.iscoroutine(cfg):
            cfg = await cfg
        client = AsyncBedrockRuntimeClient(config=cfg)
        self.stream = await client.invoke_model_with_bidirectional_stream(
            InvokeModelWithBidirectionalStreamOperationInput(model_id=MODEL_ID)
        )
        await self.send({"sessionStart": {
            "inferenceConfiguration": {"maxTokens": 1024, "topP": 0.9, "temperature": 0.7},
            "turnDetectionConfiguration": {"endpointingSensitivity": self.turn_taking},
        }})
        await self.send({"promptStart": {
            "promptName": self.prompt,
            "textOutputConfiguration": {"mediaType": "text/plain"},
            "audioOutputConfiguration": {"mediaType": "audio/lpcm", "sampleRateHertz": 24000,
                                         "sampleSizeBits": 16, "channelCount": 1,
                                         "voiceId": self.claim["voice"], "encoding": "base64",
                                         "audioType": "SPEECH"},
        }})
        await self.text_block("SYSTEM", self.claim["system"], False)
        # A rejoined call: what was said so far, so the persona carries on.
        for line in self.claim.get("history", [])[-40:]:
            role = "ASSISTANT" if line["speaker"] == "persona" else "USER"
            await self.text_block(role, line["text"], False)
        await self.send({"contentStart": {
            "promptName": self.prompt, "contentName": self.audio_name, "type": "AUDIO",
            "interactive": True, "role": "USER",
            "audioInputConfiguration": {"mediaType": "audio/lpcm", "sampleRateHertz": 16000,
                                        "sampleSizeBits": 16, "channelCount": 1,
                                        "audioType": "SPEECH", "encoding": "base64"},
        }})

    async def mic(self, pcm: bytes):
        await self.send({"audioInput": {"promptName": self.prompt, "contentName": self.audio_name,
                                        "content": base64.b64encode(pcm).decode()}})

    # -- transcript -----------------------------------------------------------------------

    def heard(self, speaker: str, text: str):
        """Collects one side's words; a change of speaker saves the previous side's line."""
        text = text.strip()
        if not text:
            return
        if self.buffer_speaker and self.buffer_speaker != speaker:
            self.flush()
        self.buffer_speaker = speaker
        self.buffer.append(text)

    def flush(self):
        if self.buffer_speaker and self.buffer:
            text = " ".join(self.buffer)
            if self.buffer_speaker == "persona" and self.guard.check(text):
                text = self.claim["deflection"]
            self.lines.put_nowait((self.buffer_speaker, text))
        self.buffer_speaker, self.buffer = None, []

    async def saver(self):
        """Posts finished lines to the app, one at a time, in order."""
        while True:
            speaker, text = await self.lines.get()
            if speaker is None:
                return
            try:
                r = await self.http.post(f"{APP_URL}/api/relay/turn",
                                         json={"sessionId": self.session_id, "speaker": speaker, "text": text})
                if r.status_code != 200:
                    log.warning("turn not saved: %s", r.status_code)
            except Exception as e:
                log.warning("turn not saved: %s", type(e).__name__)

    # -- Sonic -> browser -----------------------------------------------------------------

    async def from_sonic(self):
        try:
            _, output = await self.stream.await_output()
            async for item in output:
                raw = getattr(getattr(item, "value", None), "bytes_", None)
                if not raw:
                    log.warning("sonic sent a non-event: %s", type(item).__name__)
                    break
                await self.on_event(json.loads(raw).get("event", {}))
        except Exception as e:
            if not self.closed.is_set():
                # AWS's own message says why (for example "System instability detected"); it
                # holds no conversation text. Kept short.
                log.warning("sonic stream ended: %s: %s", type(e).__name__, str(e)[:200])
                self.end_reason = "error"
        finally:
            self.closed.set()

    async def on_event(self, e: dict):
        if "contentStart" in e:
            cs = e["contentStart"]
            extra = json.loads(cs.get("additionalModelFields") or "{}")
            self.role = cs.get("role")
            self.stage = extra.get("generationStage")
        elif "textOutput" in e:
            t = e["textOutput"]
            text = t.get("content") or ""
            role = t.get("role") or self.role
            if text.strip().startswith("{") and "interrupted" in text:
                await self.to_browser({"type": "clear"})
                return
            if role == "USER":
                self.heard("employee", text)
                await self.to_browser({"type": "caption", "speaker": "employee", "text": text})
            elif role == "ASSISTANT" and self.stage == "SPECULATIVE":
                # Sonic sends each sentence as text just before speaking it. That text is the
                # persona's transcript line (Sonic's "final" text arrives only after the audio
                # has played, too late to keep the transcript in order).
                if self.buffer_speaker != "persona":
                    self.reply_draft, self.blocked = "", False
                self.reply_draft += " " + text
                if not self.blocked and self.guard.check(self.reply_draft):
                    # Hold the reply back: drop its audio and show the stand-in line instead.
                    self.blocked = True
                    log.warning("persona reply held back by the leak guard")
                    await self.to_browser({"type": "clear"})
                    await self.to_browser({"type": "caption", "speaker": "persona",
                                           "text": self.claim["deflection"]})
                if self.blocked:
                    self.heard("persona", self.claim["deflection"])
                    self.buffer = [self.claim["deflection"]]
                else:
                    self.heard("persona", text)
                    await self.to_browser({"type": "caption", "speaker": "persona", "text": text})
        elif "audioOutput" in e:
            if self.blocked:
                return
            pcm = base64.b64decode(e["audioOutput"]["content"])
            for i in range(0, len(pcm), MAX_FRAME):
                await self.to_browser(pcm[i : i + MAX_FRAME])
        elif "usageEvent" in e:
            u = e["usageEvent"]
            total = (u.get("details") or {}).get("total") or {}
            self.usage = {
                "speech_in": (total.get("input") or {}).get("speechTokens", 0),
                "text_in": (total.get("input") or {}).get("textTokens", 0),
                "speech_out": (total.get("output") or {}).get("speechTokens", 0),
                "text_out": (total.get("output") or {}).get("textTokens", 0),
                "in": u.get("totalInputTokens", 0),
                "out": u.get("totalOutputTokens", 0),
            }
        elif "contentEnd" in e:
            if e["contentEnd"].get("stopReason") == "INTERRUPTED":
                await self.to_browser({"type": "clear"})

    # -- browser -> Sonic -----------------------------------------------------------------

    async def from_browser(self):
        try:
            while not self.closed.is_set():
                msg = await self.ws.receive()
                if msg.get("type") == "websocket.disconnect":
                    break
                if msg.get("bytes") is not None:
                    pcm = msg["bytes"]
                    if 0 < len(pcm) <= MAX_MIC_FRAME and len(pcm) % 2 == 0:
                        await self.mic(pcm)
                elif msg.get("text") is not None:
                    data = json.loads(msg["text"])
                    if data.get("type") == "end":
                        self.end_reason = "hangup"
                        break
                    if data.get("type") == "say" and isinstance(data.get("text"), str):
                        said = data["text"].strip()[:500]
                        if said:
                            self.heard("employee", said)
                            await self.text_block("USER", said, True)
        except (WebSocketDisconnect, json.JSONDecodeError, RuntimeError):
            pass
        except Exception as e:
            log.warning("browser stream ended: %s", type(e).__name__)
        finally:
            self.closed.set()

    async def clock(self):
        """Asks the persona to wrap up near the end, then ends the call at the cap."""
        left = float(self.claim["secondsLeft"])
        try:
            if left > WRAP_UP_BEFORE + 15:
                await asyncio.wait_for(self.closed.wait(), left - WRAP_UP_BEFORE)
            else:
                await asyncio.wait_for(self.closed.wait(), max(0.0, left - WRAP_UP_BEFORE))
        except asyncio.TimeoutError:
            if left > WRAP_UP_BEFORE + 15:
                await self.text_block("USER", self.claim["wrapUpCue"], True)
            try:
                await asyncio.wait_for(self.closed.wait(), min(WRAP_UP_BEFORE, left))
            except asyncio.TimeoutError:
                self.end_reason = "time"
                self.closed.set()

    async def run(self):
        await asyncio.wait_for(self.open_sonic(), 20)
        log.info("sonic stream open: turn taking %s", self.turn_taking)
        saver = asyncio.create_task(self.saver())
        tasks = [asyncio.create_task(self.from_sonic()), asyncio.create_task(self.from_browser()),
                 asyncio.create_task(self.clock())]
        await self.to_browser({"type": "ready", "secondsLeft": self.claim["secondsLeft"]})
        if self.claim.get("cue"):
            await self.text_block("USER", self.claim["cue"], True)  # the persona speaks first
        await self.closed.wait()

        # Close Sonic politely, then stop the rest.
        try:
            await self.send({"contentEnd": {"promptName": self.prompt, "contentName": self.audio_name}})
            await self.send({"promptEnd": {"promptName": self.prompt}})
            await self.send({"sessionEnd": {}})
            await self.stream.input_stream.close()
        except Exception:
            pass
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self.flush()
        self.lines.put_nowait((None, None))
        await saver
        seconds = round(time.monotonic() - self.started)
        # Every line is saved by now. Tell the browser first, so its screen moves on at once,
        # then report the end: the app scores the call there and then (5-15 seconds), even if
        # the browser has already gone.
        await self.to_browser({"type": "ended", "reason": self.end_reason})
        log.info("call ended: %s after %ss", self.end_reason, seconds)
        # Token counts only (no words), so the cost per voice minute can be measured.
        log.info("voice usage %s", json.dumps({"seconds": seconds, **self.usage}))
        try:
            answer = await self.http.post(
                f"{APP_URL}/api/relay/end", json={"sessionId": self.session_id, "seconds": seconds}, timeout=45
            )
            log.info("end reported: %s", (answer.json() or {}).get("outcome", answer.status_code))
        except Exception as e:
            log.warning("end not saved: %s", type(e).__name__)


def _ticket(ws: WebSocket, context) -> str:
    headers = getattr(context, "request_headers", None) or {}
    for k, v in headers.items():
        if k.lower() == TICKET_HEADER.lower():
            return v
    if LOCAL:  # a laptop has no AgentCore in front to turn the signed query into headers
        return ws.query_params.get(TICKET_HEADER, "")
    return ""


@app.websocket
async def handler(websocket: WebSocket, context):
    await websocket.accept()
    async with httpx.AsyncClient(timeout=10, headers={"x-relay-secret": relay_secret()}) as http:
        try:
            r = await http.post(f"{APP_URL}/api/relay/claim", json={"ticket": _ticket(websocket, context)})
        except Exception as e:
            log.warning("claim failed: %s", type(e).__name__)
            r = None
        if r is None or r.status_code != 200:
            status = r.status_code if r is not None else 0
            log.warning("claim refused: %s", status)
            message = ("This call has used its time." if status == 410
                       else "This call link has expired. Please try again.")
            await websocket.send_text(json.dumps({"type": "error", "message": message}))
            await websocket.close(code=1008)
            return
        call = Call(websocket, http, r.json())
        try:
            await call.run()
        except Exception as e:
            log.warning("call failed: %s: %s", type(e).__name__, str(e)[:300])
            await call.to_browser({"type": "error", "message": "The call dropped. Please try again."})
        if websocket.client_state == WebSocketState.CONNECTED:
            await websocket.close()


if __name__ == "__main__":
    app.run()
