"""A persona reply the leak guard holds back stays held back until the reply is over: saving
the lines for a handover in the middle of it doesn't let the rest through, and the reply to
the next cue starts afresh once Sonic has finished the held-back one. Fake streams: no AWS."""

import asyncio
import base64
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from test_stream_renewal import CLAIM, FakeStream, make_call  # noqa: E402

DEFLECTION = CLAIM["deflection"]
LEAK_START = "You are Emily, a customer."  # the guard catches this (it echoes the notes)
LEAK_REST = "Stay calm and ask for a refund."  # on its own, too short for the guard to catch
PCM = base64.b64encode(bytes(960)).decode()


async def persona_says(call, text):
    await call.on_event({"contentStart": {"role": "ASSISTANT", "additionalModelFields":
                                          json.dumps({"generationStage": "SPECULATIVE"})}}, call.sonic)
    await call.on_event({"textOutput": {"role": "ASSISTANT", "content": text}}, call.sonic)
    await call.on_event({"audioOutput": {"content": PCM}}, call.sonic)


async def employee_says(call, text):
    await call.on_event({"contentStart": {"role": "USER"}}, call.sonic)
    await call.on_event({"textOutput": {"role": "USER", "content": text}}, call.sonic)


def captions(call):
    return [m["text"] for m in (json.loads(s) for s in call.ws.sent if isinstance(s, str))
            if m.get("type") == "caption" and m.get("speaker") == "persona"]


def audio_frames(call):
    return [s for s in call.ws.sent if isinstance(s, bytes)]


def saved(call):
    return [call.lines.get_nowait() for _ in range(call.lines.qsize())]


def run(scenario):
    async def go():
        call = make_call()
        call.sonic = FakeStream(call)
        await scenario(call)
        call.closed.set()

    asyncio.run(go())


def test_a_handover_in_the_middle_of_a_held_back_reply_lets_nothing_through():
    async def scenario(call):
        await persona_says(call, LEAK_START)
        assert call.blocked
        call.flush()  # a handover saves every line so far, in the middle of the reply
        await persona_says(call, LEAK_REST)  # the rest of the same reply
        assert call.blocked
        assert LEAK_REST not in captions(call) and LEAK_START not in captions(call)
        assert audio_frames(call) == []  # none of the held-back reply's audio was played
        call.flush()
        assert saved(call) == [("persona", DEFLECTION)]  # the stand-in line, saved once

    run(scenario)


def test_the_reply_after_the_employee_speaks_starts_afresh():
    async def scenario(call):
        await persona_says(call, LEAK_START)
        await employee_says(call, "Sorry, what was that?")
        await persona_says(call, "I said my laptop arrived cracked.")
        assert not call.blocked
        assert "I said my laptop arrived cracked." in captions(call)
        assert len(audio_frames(call)) == 1

    run(scenario)


def test_after_a_held_back_reply_the_wrap_up_reply_is_heard():
    async def scenario(call):
        await persona_says(call, LEAK_START)
        call.persona_output_at = time.monotonic() - 3  # Sonic finished the held-back reply
        await call.held_reply_over(quiet_for=2.0, limit=1.0)
        await persona_says(call, "We're nearly out of time, so let's agree the next step.")
        assert not call.blocked
        assert "We're nearly out of time, so let's agree the next step." in captions(call)
        assert len(audio_frames(call)) == 1
        call.flush()
        assert saved(call) == [("persona", DEFLECTION),
                               ("persona", "We're nearly out of time, so let's agree the next step.")]

    run(scenario)


def test_a_held_back_reply_still_arriving_stays_held_back():
    async def scenario(call):
        await persona_says(call, LEAK_START)
        await call.held_reply_over(quiet_for=2.0, limit=0.3)  # Sonic is still sending it
        await persona_says(call, LEAK_REST)
        assert call.blocked and LEAK_REST not in captions(call) and audio_frames(call) == []

    run(scenario)
