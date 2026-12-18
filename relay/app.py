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
import re
import time
import uuid
from collections import deque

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
# One connection (a "leg") lasts at most this long on AgentCore: the runtime's maxLifetime
# (SESSION_MAX_SECONDS is set to match it), and never more than the 60-minute WebSocket limit.
LEG_SECONDS = min(int(os.environ.get("SESSION_MAX_SECONDS", "900")), 3600)
# The longest call without a handover: what this relay tells an app that can't hand over.
MAX_CALL_SECONDS = int(os.environ.get("MAX_CALL_SECONDS", str(LEG_SECONDS - 60)))
# A longer call moves to a new leg: the relay asks the browser to hand over at a quiet moment
# once HANDOVER_AFTER has passed (regardless at HANDOVER_DEADLINE), and the browser opens a new
# connection and lets this one go. A leg that hasn't handed over by LEG_END ends the call
# (it is still scored). Shorter settings are for tests.
HANDOVER_AFTER = float(os.environ.get("HANDOVER_AFTER", str(LEG_SECONDS - 300)))
LEG_END = LEG_SECONDS - 30
HANDOVER_DEADLINE = min(HANDOVER_AFTER + 120, LEG_END - 60)
HANDOVER_RETRY_AFTER = 60  # seconds after a failed handover before asking again
HANDOVER_WAIT = 30  # seconds the browser has to hand over before the relay tries again later

# Nova Sonic closes a stream after about 8 minutes, so a call moves to a new stream (with the
# conversation so far) every few minutes: at a quiet moment once SWAP_AFTER has passed, or
# regardless at SWAP_DEADLINE. Shorter settings are for tests.
SWAP_AFTER = float(os.environ.get("SONIC_SWAP_AFTER", "360"))
SWAP_DEADLINE = SWAP_AFTER + 60
STREAM_SAFE = SWAP_DEADLINE + 30  # a call ending within this of a stream's start needs no swap
MAX_RECOVERIES = 3  # streams Sonic may drop in one call before the call ends
# Saving a line or the call's end: after no answer or a 5xx, try again after these waits.
APP_RETRY_DELAYS = (0.5, 2.0)
# Why the app refused a call (its "code"), as the employee sees it.
CLAIM_REFUSED = {
    "no_minutes": "Today's voice minutes are used up. Practise by text, or call again tomorrow.",
    "call_used": "This call has already been used. Get your score, or start a new call.",
}
MIC_QUIET_FOR = 0.7  # seconds of a quiet microphone that count as a pause
LOUD = 400  # microphone level (mean absolute 16-bit sample) that counts as speech
PENDING_MAX_BYTES = 16_000 * 2 * 15  # up to 15 s of untranscribed speech is replayed
HISTORY_MESSAGES = 60
HISTORY_MESSAGE_CHARS = 1_000
HISTORY_CHARS = 20_000
HISTORY_OPENS = "(The call connects.)"
HISTORY_CONTINUES = "(The call continues.)"
# On a phone speaker the microphone can pick up the persona's own voice. An employee line
# spoken while the persona's audio was playing, and mostly made of the persona's recent words
# in the same order, is that echo: it's kept out of the transcript (and so the score).
ECHO_WINDOW = 20  # seconds of the persona's recent lines an echo is compared with
ECHO_MIN_WORDS = 3  # shorter lines ("yes", "okay sure") are never treated as echoes
ECHO_SHARE = 0.7  # this share of the line's words, in order, among the persona's words
RESUME_CUE = ("[The line cut out for a moment and is back now. In character, pick up where the "
              "conversation left off.]")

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


def mic_level(pcm: bytes) -> float:
    """How loud a microphone frame is: the mean absolute sample (16-bit), from every 4th sample."""
    samples = memoryview(pcm).cast("h")[::4]
    return sum(abs(x) for x in samples) / max(1, len(samples))


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower())


def is_echo(text: str, persona_recent: list[str]) -> bool:
    """True if an employee line is mostly the persona's recent words, in the same order."""
    said = _words(text)
    if len(said) < ECHO_MIN_WORDS:
        return False
    heard = _words(" ".join(persona_recent))
    if not heard:
        return False
    # Longest common subsequence of words (the lines are short: at most a few hundred words).
    row = [0] * (len(heard) + 1)
    for w in said:
        prev_diag = 0
        for j, h in enumerate(heard, 1):
            keep = row[j]
            row[j] = prev_diag + 1 if w == h else max(row[j], row[j - 1])
            prev_diag = keep
    return row[-1] >= ECHO_SHARE * len(said)


def build_history(lines: list[tuple[str, str]]) -> list[tuple[str, str]]:
    """The conversation so far, as Nova Sonic's history: roles USER and ASSISTANT, one speaker
    per message (a speaker's lines in a row are joined), the most recent messages within the
    size limits, and always starting with a USER message, as Sonic requires."""
    messages: list[list[str]] = []
    for speaker, text in lines:
        text = (text or "").strip()
        if not text:
            continue
        role = "ASSISTANT" if speaker == "persona" else "USER"
        if messages and messages[-1][0] == role:
            messages[-1][1] += " " + text
        else:
            messages.append([role, text])
    kept: list[tuple[str, str]] = []
    total = 0
    for role, text in reversed(messages):
        if len(text) > HISTORY_MESSAGE_CHARS:
            text = "..." + text[-HISTORY_MESSAGE_CHARS:]
        if len(kept) >= HISTORY_MESSAGES or total + len(text) > HISTORY_CHARS:
            break
        kept.append((role, text))
        total += len(text)
    kept.reverse()
    trimmed = len(kept) < len(messages)
    if not kept or kept[0][0] != "USER":
        kept.insert(0, ("USER", HISTORY_CONTINUES if trimmed else HISTORY_OPENS))
    return kept


def handover_due(age: float, seconds_left: float) -> bool:
    """Whether this leg must hand the call over: it is old enough, and the call will outlast
    the leg."""
    return age >= HANDOVER_AFTER and age + seconds_left > LEG_END - 10


def swap_due(age: float, seconds_left: float) -> bool:
    """Whether the current Sonic stream must be renewed before the call ends: it is old enough,
    and the call will outlast what is safe for one stream."""
    return age >= SWAP_AFTER and age + seconds_left > STREAM_SAFE


class SonicStream:
    """One Nova Sonic stream. A call opens a new one every few minutes (a stream lasts about
    8), and when Sonic ends one unexpectedly."""

    def __init__(self, call: "Call"):
        self.call = call
        self.prompt = str(uuid.uuid4())
        self.audio_name = str(uuid.uuid4())
        self.stream = None
        self.opened = time.monotonic()
        self.usage: dict = {}
        self.error: str | None = None
        self.ended = False

    async def send(self, body: dict):
        await self.stream.input_stream.send(_ev(body))

    async def text_block(self, role: str, text: str, interactive: bool):
        name = str(uuid.uuid4())
        await self.send({"contentStart": {"promptName": self.prompt, "contentName": name, "type": "TEXT",
                                          "interactive": interactive, "role": role,
                                          "textInputConfiguration": {"mediaType": "text/plain"}}})
        await self.send({"textInput": {"promptName": self.prompt, "contentName": name, "content": text}})
        await self.send({"contentEnd": {"promptName": self.prompt, "contentName": name}})

    async def open(self, history: list[tuple[str, str]]):
        call = self.call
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
            "turnDetectionConfiguration": {"endpointingSensitivity": call.turn_taking},
        }})
        await self.send({"promptStart": {
            "promptName": self.prompt,
            "textOutputConfiguration": {"mediaType": "text/plain"},
            "audioOutputConfiguration": {"mediaType": "audio/lpcm", "sampleRateHertz": 24000,
                                         "sampleSizeBits": 16, "channelCount": 1,
                                         "voiceId": call.claim["voice"], "encoding": "base64",
                                         "audioType": "SPEECH"},
        }})
        await self.text_block("SYSTEM", call.claim["system"], False)
        # What was said so far (empty on a new call), so the persona carries on.
        for role, text in history:
            await self.text_block(role, text, False)
        await self.send({"contentStart": {
            "promptName": self.prompt, "contentName": self.audio_name, "type": "AUDIO",
            "interactive": True, "role": "USER",
            "audioInputConfiguration": {"mediaType": "audio/lpcm", "sampleRateHertz": 16000,
                                        "sampleSizeBits": 16, "channelCount": 1,
                                        "audioType": "SPEECH", "encoding": "base64"},
        }})
        self.opened = time.monotonic()

    async def mic(self, pcm: bytes):
        await self.send({"audioInput": {"promptName": self.prompt, "contentName": self.audio_name,
                                        "content": base64.b64encode(pcm).decode()}})

    async def read(self):
        """Passes this stream's events to the call, until the stream ends."""
        try:
            _, output = await self.stream.await_output()
            async for item in output:
                raw = getattr(getattr(item, "value", None), "bytes_", None)
                if not raw:
                    log.warning("sonic sent a non-event: %s", type(item).__name__)
                    break
                await self.call.on_event(json.loads(raw).get("event", {}), self)
        except Exception as e:
            # AWS's own message says why (for example "Invalid input request"); it holds no
            # conversation text. Kept short.
            self.error = f"{type(e).__name__}: {str(e)[:200]}"
        finally:
            self.ended = True
            await self.call.stream_ended(self)

    async def close(self):
        """Ends the stream the way Sonic asks: audio, then prompt, then session."""
        if self.ended or self.stream is None:
            return
        self.ended = True
        try:
            await self.send({"contentEnd": {"promptName": self.prompt, "contentName": self.audio_name}})
            await self.send({"promptEnd": {"promptName": self.prompt}})
            await self.send({"sessionEnd": {}})
            await self.stream.input_stream.close()
        except Exception:
            pass


class Call:
    """One voice call: the browser socket, the current Sonic stream, and the transcript."""

    def __init__(self, ws: WebSocket, http: httpx.AsyncClient, claim: dict):
        # How long a pause ends the employee's turn: set by the persona's difficulty (claim).
        turn_taking = str(claim.get("turnTaking", "MEDIUM")).upper()
        self.turn_taking = turn_taking if turn_taking in ("HIGH", "MEDIUM", "LOW") else "MEDIUM"
        self.ws = ws
        self.http = http
        self.claim = claim
        self.session_id = claim["sessionId"]
        self.guard = LeakChecker(claim["guard"]["personaName"], claim["guard"]["instructions"])
        self.closed = asyncio.Event()
        self.end_reason = "hangup"
        self.started = time.monotonic()
        self.lines: asyncio.Queue = asyncio.Queue()  # (speaker, text) to save, in order
        # Everything said, for the history a new Sonic stream starts with.
        self.transcript: list[tuple[str, str]] = [
            (str(m.get("speaker")), str(m.get("text"))) for m in claim.get("history", [])
        ]
        # The persona's current reply: speculative text (before its audio, for the guard and
        # captions), final text (what was actually spoken, for the transcript).
        self.role = None
        self.stage = None
        self.reply_draft = ""
        # A reply the leak guard held back stays held back until the employee speaks, a new
        # stream starts, or Sonic has finished it before the wrap-up cue (held_reply_over).
        # Saving lines (for a handover) doesn't end it, so the rest can't slip through.
        self.reply_open = False
        self.blocked = False
        self.deflected = False  # the stand-in line for the held-back reply is already collected
        self.persona_output_at = 0.0  # the persona's last text or audio from Sonic, even if dropped
        self.buffer_speaker = None
        self.buffer: list[str] = []
        self.send_lock = asyncio.Lock()
        # Sonic streams: the current one gets the microphone; all are kept for their usage.
        self.sonic: SonicStream | None = None
        self.streams: list[SonicStream] = []
        self.readers: list[asyncio.Task] = []
        self.swapping = False
        self.held: list[bytes] = []  # microphone audio that arrives during a swap
        self.recoveries = 0
        self.swap_failed_at = 0.0
        # Is it a quiet moment? (Renewing a stream then is invisible to the employee.)
        self.play_end = 0.0  # when the persona's audio sent so far finishes playing
        self.mic_loud_at = 0.0
        self.awaiting_reply = False  # the employee finished a turn; the persona hasn't answered
        # The employee's words not yet transcribed by Sonic, replayed into a new stream.
        self.preroll: deque[bytes] = deque(maxlen=5)
        self.pending: deque[bytes] = deque()
        self.pending_bytes = 0
        # Moving the call to a new leg (connection): see handoverer().
        self.seconds_before = float(claim.get("secondsUsed") or 0)  # the call's time on earlier legs
        self.handover_asked_at = 0.0
        self.handover_failed_at = 0.0
        self.handed_over = False
        # This connection's number in the call (from the app; an older app doesn't say). A new
        # leg only carries the call once the browser has moved to it (sent it anything): one
        # it never moved to (the handover was given up) must not end the call.
        self.leg = claim.get("leg") if isinstance(claim.get("leg"), int) else None
        self.adopted = not claim.get("continuation")
        self.ready_sent = False
        # Echo on a phone speaker: see is_echo().
        self.persona_said: deque[tuple[float, str]] = deque(maxlen=20)  # (when, line)
        self.loud_while_playing_at = 0.0  # the microphone was loud while the persona's audio played
        self.employee_line_at = 0.0  # when the last employee line was finished
        self.background: set[asyncio.Task] = set()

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

    def seconds_left(self) -> float:
        return float(self.claim["secondsLeft"]) - (time.monotonic() - self.started)

    # -- Sonic streams --------------------------------------------------------------------

    def new_stream(self) -> SonicStream:
        return SonicStream(self)

    async def start_stream(self, history: list[tuple[str, str]]) -> SonicStream:
        stream = self.new_stream()
        self.streams.append(stream)
        await asyncio.wait_for(stream.open(history), 20)
        self.readers.append(asyncio.create_task(stream.read()))
        return stream

    async def stream_ended(self, stream: SonicStream):
        """A stream stopped sending. Expected for a replaced stream; otherwise Sonic dropped
        it mid-call, and the call carries on in a new stream."""
        if stream is not self.sonic or self.closed.is_set():
            return
        log.warning("sonic stream ended: %s", stream.error or "no reason given")
        if self.recoveries >= MAX_RECOVERIES or self.seconds_left() < 15:
            self.end_reason = "error"
            self.closed.set()
            return
        self.recoveries += 1
        asyncio.create_task(self.swap("recover"))

    async def swap(self, reason: str):
        """Moves the call to a new Sonic stream, with the conversation so far. The employee's
        microphone audio is held meanwhile and replayed, so no words are lost."""
        if self.swapping or self.closed.is_set():
            return
        self.swapping = True
        # The employee's untranscribed words so far. (Audio from now on is held separately;
        # taking it from here too would replay it twice.)
        replay = list(self.pending)
        began = time.monotonic()
        old = self.sonic
        age = began - old.opened if old else 0.0
        self.flush()
        history = build_history(self.transcript)
        new = None
        for attempt in (1, 2):
            try:
                new = await self.start_stream(history)
                break
            except Exception as e:
                log.warning("sonic swap attempt %s failed: %s", attempt, type(e).__name__)
        if new is None:
            if reason == "recover" or (old and old.ended):
                self.swapping = False
                self.held = []
                self.end_reason = "error"
                self.closed.set()
                return
            # The old stream still works and carries on, its reply (and the leak guard's hold on
            # it) as it was. What the employee said during the attempt goes to it first, in
            # order, before the microphone does again.
            self.swap_failed_at = time.monotonic()  # retry soon
            try:
                while self.held:
                    frames, self.held = self.held, []
                    for frame in frames:
                        await old.mic(frame)
            except Exception:
                self.held = []  # the old stream is ending too; stream_ended() takes it from here
            self.swapping = False
            return
        self.sonic = new
        # A new stream starts a new reply: the leak guard starts afresh.
        self.role = self.stage = None
        self.reply_draft, self.blocked, self.deflected = "", False, False
        self.reply_open = False
        # Replay what the employee said that Sonic hadn't transcribed yet, then what arrived
        # during the swap, then hand the microphone over.
        try:
            for frame in replay:
                await new.mic(frame)
            while self.held:
                frames, self.held = self.held, []
                for frame in frames:
                    await new.mic(frame)
        except Exception:
            pass
        self.swapping = False
        if old:
            asyncio.create_task(old.close())
        if reason == "recover":
            # The persona was cut off: let it pick up where the conversation left off.
            await new.text_block("USER", self.claim.get("resumeCue") or RESUME_CUE, True)
        log.info("sonic swap (%s): after %ss, took %.1fs, history %s messages",
                 reason, round(age), time.monotonic() - began, len(history))

    def quiet(self) -> bool:
        """Nobody is talking and nobody is waiting for an answer."""
        now = time.monotonic()
        return (not self.awaiting_reply and self.buffer_speaker != "employee"
                and now > self.play_end + 0.3 and now - self.mic_loud_at > MIC_QUIET_FOR)

    async def renewer(self):
        """Renews the Sonic stream before Sonic's time limit: at a quiet moment once it's due,
        or regardless at the deadline."""
        while not self.closed.is_set():
            await asyncio.sleep(0.25)
            stream = self.sonic
            if self.swapping or stream is None or time.monotonic() - self.swap_failed_at < 10:
                continue
            age = time.monotonic() - stream.opened
            if swap_due(age, self.seconds_left()) and (age >= SWAP_DEADLINE or self.quiet()):
                await self.swap("renew")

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
            now = time.monotonic()
            if self.buffer_speaker == "persona" and self.guard.check(text):
                text = self.claim["deflection"]
            if self.buffer_speaker == "persona":
                self.persona_said.append((now, text))
            if self.buffer_speaker == "employee" and self.echoed(text):
                # The microphone heard the persona: not the employee's words. Kept out of the
                # transcript, the history and the score; the caption is taken back.
                log.info("echo dropped: %s words", len(_words(text)))
                self.notify({"type": "drop-caption", "text": text})
            else:
                self.lines.put_nowait((self.buffer_speaker, text))
                self.transcript.append((self.buffer_speaker, text))
            if self.buffer_speaker == "employee":
                self.employee_line_at = now
        self.buffer_speaker, self.buffer = None, []

    def echoed(self, text: str) -> bool:
        """Was this employee line the persona's own voice, picked up by the microphone?"""
        if self.loud_while_playing_at <= self.employee_line_at:
            return False  # nothing was said over the persona's audio since the last line
        since = time.monotonic() - ECHO_WINDOW
        return is_echo(text, [t for when, t in self.persona_said if when >= since])

    def notify(self, message: dict):
        """Sends the browser a message from code that can't wait for it."""
        task = asyncio.get_running_loop().create_task(self.to_browser(message))
        self.background.add(task)
        task.add_done_callback(self.background.discard)

    async def saver(self):
        """Posts finished lines to the app, one at a time, in order."""
        while True:
            speaker, text = await self.lines.get()
            try:
                if speaker is None:
                    return
                r = await self.post_app("/api/relay/turn",
                                        {"sessionId": self.session_id, "speaker": speaker, "text": text})
                if r.status_code != 200:
                    log.warning("turn not saved: %s", r.status_code)
            except Exception as e:
                log.warning("turn not saved: %s", type(e).__name__)
            finally:
                self.lines.task_done()

    async def post_app(self, path: str, body: dict, timeout: float | None = None) -> httpx.Response:
        """POSTs to the app, trying again after a brief failure (no answer, or a 5xx), up to
        len(APP_RETRY_DELAYS) more times. A retry says so ("retry": true), so the app can tell
        a line it already saved from a new one. Returns the last answer; raises if none came."""
        answer, error = None, None
        for attempt, delay in enumerate((0.0, *APP_RETRY_DELAYS)):
            if delay:
                await asyncio.sleep(delay)
            payload = dict(body, retry=True) if attempt else body
            try:
                answer = await self.http.post(f"{APP_URL}{path}", json=payload,
                                              **({"timeout": timeout} if timeout else {}))
            except httpx.HTTPError as e:  # timed out, or couldn't connect
                answer, error = None, e
                continue
            if answer.status_code < 500:
                return answer
        if answer is not None:
            return answer
        raise error or RuntimeError("no answer")

    # -- moving to a new leg --------------------------------------------------------------

    async def ask_handover(self):
        """Saves every line (so the new leg starts from the whole transcript), then asks the
        browser to move the call to a new connection."""
        self.flush()
        await self.lines.join()
        self.handover_asked_at = time.monotonic()
        await self.to_browser({"type": "handover"})
        log.info("handover asked after %ss", round(time.monotonic() - self.started))

    async def handoverer(self):
        """Hands a long call over to a new leg before this leg's time runs out."""
        while not self.closed.is_set():
            await asyncio.sleep(0.25)
            now = time.monotonic()
            age = now - self.started
            if age >= LEG_END:
                log.warning("leg time ran out before a handover")
                self.end_reason = "error"
                self.closed.set()
                return
            if not self.claim.get("handover"):
                continue  # this app's browser can't hand over (its calls fit in one leg)
            if self.handover_asked_at:
                if now - self.handover_asked_at > HANDOVER_WAIT:
                    log.warning("handover not done in %ss: trying again later", HANDOVER_WAIT)
                    self.handover_asked_at, self.handover_failed_at = 0.0, now
                continue
            if self.swapping or now - self.handover_failed_at < HANDOVER_RETRY_AFTER:
                continue
            if handover_due(age, self.seconds_left()) and (age >= HANDOVER_DEADLINE or self.quiet()):
                await self.ask_handover()

    # -- Sonic -> browser -----------------------------------------------------------------

    async def on_event(self, e: dict, stream: SonicStream):
        if "usageEvent" in e:
            u = e["usageEvent"]
            total = (u.get("details") or {}).get("total") or {}
            stream.usage = {
                "speech_in": (total.get("input") or {}).get("speechTokens", 0),
                "text_in": (total.get("input") or {}).get("textTokens", 0),
                "speech_out": (total.get("output") or {}).get("speechTokens", 0),
                "text_out": (total.get("output") or {}).get("textTokens", 0),
                "in": u.get("totalInputTokens", 0),
                "out": u.get("totalOutputTokens", 0),
            }
            return
        if stream is not self.sonic:
            return  # a replaced stream: the new one carries the conversation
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
                self.play_end = time.monotonic()
                await self.to_browser({"type": "clear"})
                return
            if role == "USER":
                self.reply_open = False  # the employee spoke: the persona's next words are a new reply
                # Sonic has transcribed the employee's turn: nothing of it to replay any more.
                self.pending.clear()
                self.pending_bytes = 0
                self.awaiting_reply = True
                self.heard("employee", text)
                await self.to_browser({"type": "caption", "speaker": "employee", "text": text})
            elif role == "ASSISTANT" and self.stage == "SPECULATIVE":
                self.awaiting_reply = False
                # Sonic sends each sentence as text just before speaking it. That text is the
                # persona's transcript line (Sonic's "final" text arrives only after the audio
                # has played, too late to keep the transcript in order).
                self.persona_output_at = time.monotonic()
                if not self.reply_open:
                    # A new reply: the guard starts afresh, and the last reply is its own line.
                    if self.buffer_speaker == "persona":
                        self.flush()
                    self.reply_open = True
                    self.reply_draft, self.blocked, self.deflected = "", False, False
                self.reply_draft += " " + text
                if not self.blocked and self.guard.check(self.reply_draft):
                    # Hold the reply back: drop its audio and show the stand-in line instead.
                    self.blocked = True
                    log.warning("persona reply held back by the leak guard")
                    self.play_end = time.monotonic()
                    await self.to_browser({"type": "clear"})
                    await self.to_browser({"type": "caption", "speaker": "persona",
                                           "text": self.claim["deflection"]})
                if self.blocked:
                    # The whole reply becomes the stand-in line, collected once (a handover
                    # may have saved the lines so far in the middle of it).
                    if self.buffer_speaker == "persona":
                        self.buffer = [self.claim["deflection"]]
                    elif not self.deflected:
                        self.heard("persona", self.claim["deflection"])
                    self.deflected = True
                else:
                    self.heard("persona", text)
                    await self.to_browser({"type": "caption", "speaker": "persona", "text": text})
        elif "audioOutput" in e:
            self.persona_output_at = time.monotonic()
            if self.blocked:
                return
            pcm = base64.b64decode(e["audioOutput"]["content"])
            self.play_end = max(self.play_end, time.monotonic()) + len(pcm) / 48_000
            for i in range(0, len(pcm), MAX_FRAME):
                await self.to_browser(pcm[i : i + MAX_FRAME])
        elif "contentEnd" in e:
            if e["contentEnd"].get("stopReason") == "INTERRUPTED":
                self.play_end = time.monotonic()
                await self.to_browser({"type": "clear"})

    # -- browser -> Sonic -----------------------------------------------------------------

    async def mic(self, pcm: bytes):
        if mic_level(pcm) > LOUD:
            self.mic_loud_at = time.monotonic()
            if self.mic_loud_at < self.play_end:
                self.loud_while_playing_at = self.mic_loud_at
            if not self.pending:
                self.pending.extend(self.preroll)  # keep the start of the word
                self.pending_bytes = sum(len(f) for f in self.pending)
        if self.pending:
            self.pending.append(pcm)
            self.pending_bytes += len(pcm)
            while self.pending_bytes > PENDING_MAX_BYTES:
                self.pending_bytes -= len(self.pending.popleft())
        else:
            self.preroll.append(pcm)
        if self.swapping:
            self.held.append(pcm)
            return
        try:
            await self.sonic.mic(pcm)
        except Exception:
            pass  # the stream is ending; stream_ended() moves the call to a new one

    async def from_browser(self):
        try:
            while not self.closed.is_set():
                msg = await self.ws.receive()
                if msg.get("type") == "websocket.disconnect":
                    break
                self.adopted = True
                if msg.get("bytes") is not None:
                    pcm = msg["bytes"]
                    if 0 < len(pcm) <= MAX_MIC_FRAME and len(pcm) % 2 == 0:
                        await self.mic(pcm)
                elif msg.get("text") is not None:
                    data = json.loads(msg["text"])
                    if data.get("type") == "end":
                        self.end_reason = "hangup"
                        break
                    if data.get("type") == "handover-done" and self.handover_asked_at:
                        # The browser now talks to the new leg, which carries on the call.
                        self.handed_over = True
                        self.end_reason = "handover"
                        break
                    if data.get("type") == "handover-failed" and self.handover_asked_at:
                        log.warning("handover failed in the browser: trying again later")
                        self.handover_asked_at, self.handover_failed_at = 0.0, time.monotonic()
                    if data.get("type") == "say" and isinstance(data.get("text"), str):
                        said = data["text"].strip()[:500]
                        while self.swapping:  # a new stream is opening: send it there
                            await asyncio.sleep(0.05)
                        if said:
                            self.heard("employee", said)
                            self.awaiting_reply = True
                            # The employee spoke (Sonic doesn't echo a typed line back as USER
                            # text): the persona's next words are a new reply, checked afresh.
                            self.reply_open = False
                            try:
                                await self.sonic.text_block("USER", said, True)
                            except Exception as e:
                                # The stream is ending: stream_ended() moves the call to a new
                                # one, whose history has this line. The call goes on.
                                log.warning("typed line not sent: %s", type(e).__name__)
        except (WebSocketDisconnect, json.JSONDecodeError, RuntimeError):
            pass
        except Exception as e:
            log.warning("browser stream ended: %s", type(e).__name__)
        finally:
            self.closed.set()

    async def held_reply_over(self, quiet_for: float = 2.0, limit: float = 10.0):
        """If the persona's reply is held back, waits for Sonic to finish it (no text or audio
        for `quiet_for` seconds, at most `limit`), then ends it, so the reply to the next cue
        starts afresh instead of being held back too. If it's still arriving, it stays held."""
        waited_until = time.monotonic() + limit
        while self.blocked and self.reply_open and time.monotonic() < waited_until:
            if time.monotonic() - self.persona_output_at >= quiet_for:
                self.reply_open = False
                return
            await asyncio.sleep(0.1)

    async def clock(self):
        """Asks the persona to wrap up near the end, then ends the call at the cap."""
        left = float(self.claim["secondsLeft"])
        end_at = time.monotonic() + left
        try:
            await asyncio.wait_for(self.closed.wait(), max(0.0, left - WRAP_UP_BEFORE))
        except asyncio.TimeoutError:
            if left > WRAP_UP_BEFORE + 15:
                while self.swapping:
                    await asyncio.sleep(0.1)
                await self.held_reply_over()
                try:
                    await self.sonic.text_block("USER", self.claim["wrapUpCue"], True)
                except Exception:
                    pass
            try:
                await asyncio.wait_for(self.closed.wait(), max(0.0, end_at - time.monotonic()))
            except asyncio.TimeoutError:
                self.end_reason = "time"
                self.closed.set()

    async def run(self):
        saver = asyncio.create_task(self.saver())
        tasks: list[asyncio.Task] = []
        failed: Exception | None = None
        try:
            self.sonic = await self.start_stream(build_history(self.transcript) if self.transcript else [])
            log.info("sonic stream open: turn taking %s", self.turn_taking)
            tasks = [asyncio.create_task(self.from_browser()), asyncio.create_task(self.clock()),
                     asyncio.create_task(self.renewer()), asyncio.create_task(self.handoverer())]
            await self.to_browser({"type": "ready", "secondsLeft": self.claim["secondsLeft"]})
            self.ready_sent = True
            if self.claim.get("cue"):
                await self.sonic.text_block("USER", self.claim["cue"], True)  # the persona speaks first
            await self.closed.wait()
        except Exception as e:
            # The call couldn't start (or carry on): still stop everything and report the end,
            # so the call doesn't hold its minutes and a live-call slot for the rest of its time.
            failed = e
            self.end_reason = "error"
            self.closed.set()
        await self.wind_up(tasks, saver)
        if failed:
            raise failed

    async def wind_up(self, tasks: list[asyncio.Task], saver: asyncio.Task):
        """Stops the leg's work, saves every line, and reports how the leg ended."""
        # Close Sonic politely, then stop the rest.
        for stream in self.streams:
            await stream.close()
        for t in tasks + self.readers:
            t.cancel()
        await asyncio.gather(*tasks, *self.readers, return_exceptions=True)
        self.flush()
        self.lines.put_nowait((None, None))
        await saver
        leg_seconds = round(time.monotonic() - self.started)
        seconds = round(self.seconds_before) + leg_seconds  # the whole call, over all its legs
        if not self.handed_over and self.ready_sent and self.adopted:
            # Every line is saved by now. Tell the browser first, so its screen moves on at
            # once, then report the end: the app scores the call there and then (5-15
            # seconds), even if the browser has already gone.
            await self.to_browser({"type": "ended", "reason": self.end_reason})
        log.info("leg ended: %s after %ss, call at %ss (%s Sonic streams, %s recovered)",
                 self.end_reason, leg_seconds, seconds, len(self.streams), self.recoveries)
        # Token counts only (no words), so the cost per voice minute can be measured; summed
        # over the call's Sonic streams.
        usage: dict[str, int] = {}
        for stream in self.streams:
            for k, v in stream.usage.items():
                usage[k] = usage.get(k, 0) + int(v or 0)
        log.info("voice usage %s", json.dumps({"seconds": leg_seconds, **usage}))
        if self.handed_over:
            return  # the call goes on in the new leg, which reports its end
        report: dict = {"sessionId": self.session_id, "seconds": seconds}
        if self.leg is not None:
            report["leg"] = self.leg  # the app ignores an older leg's end once a newer one carries the call
        if not self.adopted:
            report["unused"] = True  # the browser never moved here: the call goes on in the leg before
        try:
            answer = await self.post_app("/api/relay/end", report, timeout=45)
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


def claim_refusal(status: int, answer) -> dict:
    """What the browser is told when the app refuses a call. A known reason comes with its
    code, so the page shows the right next step (text practice, or the score) instead of
    "try again"."""
    code = answer.get("code") if isinstance(answer, dict) else None
    if code in CLAIM_REFUSED:
        return {"type": "error", "message": CLAIM_REFUSED[code], "code": code}
    return {"type": "error", "message": ("This call has used its time." if status == 410
                                         else "This call link has expired. Please try again.")}


@app.websocket
async def handler(websocket: WebSocket, context):
    await websocket.accept()
    async with httpx.AsyncClient(timeout=10, headers={"x-relay-secret": relay_secret()}) as http:
        try:
            # maxCallSeconds: how long a call one connection runs (it renews Sonic streams; an
            # older relay doesn't say, and the app keeps its calls to 7 minutes). handover: it
            # can move a longer call to a new connection, if the app's browser can.
            r = await http.post(f"{APP_URL}/api/relay/claim",
                                json={"ticket": _ticket(websocket, context), "maxCallSeconds": MAX_CALL_SECONDS,
                                      "handover": True})
        except Exception as e:
            log.warning("claim failed: %s", type(e).__name__)
            r = None
        if r is None or r.status_code != 200:
            status = r.status_code if r is not None else 0
            log.warning("claim refused: %s", status)
            try:
                answer = r.json() if r is not None else None
            except Exception:
                answer = None
            await websocket.send_text(json.dumps(claim_refusal(status, answer)))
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
