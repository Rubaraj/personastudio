"""A call moves to a new Nova Sonic stream (every few minutes, or when Sonic drops one) without
losing what was said: the history, the employee's untranscribed words, and audio that arrives
during the switch. Uses fake streams, so no AWS."""

import asyncio
import pathlib
import struct
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

import app  # noqa: E402
from app import Call, SonicStream, build_history, mic_level, swap_due  # noqa: E402
from starlette.websockets import WebSocketState  # noqa: E402

CLAIM = {
    "sessionId": "s1",
    "voice": "tiffany",
    "system": "You are Emily.",
    "secondsLeft": 1200,
    "wrapUpCue": "[wrap up]",
    "deflection": "Sorry, I lost my train of thought.",
    "guard": {"personaName": "Emily", "instructions": "Stay calm and ask for a refund."},
}

LOUD_FRAME = struct.pack("<1600h", *([3000, -3000] * 800))
QUIET_FRAME = bytes(3200)


class FakeWs:
    client_state = WebSocketState.CONNECTED

    def __init__(self):
        self.sent = []

    async def send_text(self, text):
        self.sent.append(text)

    async def send_bytes(self, data):
        self.sent.append(data)


class FakeStream(SonicStream):
    fail_opens = 0  # how many opens fail before one succeeds
    open_delay = 0.0

    def __init__(self, call):
        super().__init__(call)
        self.history = None
        self.frames = []
        self.texts = []
        self.closed = False
        self.stop = asyncio.Event()

    async def open(self, history):
        await asyncio.sleep(FakeStream.open_delay)
        if FakeStream.fail_opens:
            FakeStream.fail_opens -= 1
            raise RuntimeError("could not open")
        self.history = history

    async def mic(self, pcm):
        self.frames.append(pcm)

    async def text_block(self, role, text, interactive):
        self.texts.append((role, text))

    async def read(self):
        await self.stop.wait()
        self.ended = True
        await self.call.stream_ended(self)

    async def close(self):
        self.closed = True
        self.ended = True


def make_call(**claim):
    call = Call(FakeWs(), None, dict(CLAIM, **claim))
    call.new_stream = lambda: FakeStream(call)
    return call


def reset_fakes():
    FakeStream.fail_opens = 0
    FakeStream.open_delay = 0.0


# -- history -----------------------------------------------------------------------------


def test_history_starts_with_the_employee():
    history = build_history([("persona", "Hello, this is Emily."), ("employee", "Hi Emily.")])
    assert history[0] == ("USER", app.HISTORY_OPENS)
    assert history[1:] == [("ASSISTANT", "Hello, this is Emily."), ("USER", "Hi Emily.")]


def test_history_joins_a_speakers_lines_and_skips_blanks():
    history = build_history([("employee", "Hi."), ("employee", "Can you hear me?"), ("persona", " "),
                             ("persona", "Yes.")])
    assert history == [("USER", "Hi. Can you hear me?"), ("ASSISTANT", "Yes.")]


def test_history_keeps_the_most_recent_within_the_limits():
    lines = [("persona" if i % 2 else "employee", f"line {i} " + "x" * 900) for i in range(100)]
    history = build_history(lines)
    assert sum(len(t) for _, t in history) <= app.HISTORY_CHARS + len(app.HISTORY_CONTINUES)
    assert history[-1][1].startswith("line 99")
    assert history[0][0] == "USER"
    roles = [r for r, _ in history]
    assert all(a != b for a, b in zip(roles, roles[1:])), "speakers alternate"


def test_long_messages_keep_their_end():
    history = build_history([("employee", "a" * 5000 + " the end")])
    assert len(history[0][1]) <= app.HISTORY_MESSAGE_CHARS + 3 and history[0][1].endswith("the end")


# -- when to renew -----------------------------------------------------------------------


def test_swap_due():
    assert not swap_due(app.SWAP_AFTER - 1, 3600)  # too early
    assert swap_due(app.SWAP_AFTER, 3600)  # due, and the call outlasts the stream
    assert not swap_due(app.SWAP_AFTER, 10)  # the call ends before the stream must


def test_mic_level():
    assert mic_level(LOUD_FRAME) > app.LOUD
    assert mic_level(QUIET_FRAME) < app.LOUD


def test_quiet_waits_for_everyone():
    call = make_call()
    assert call.quiet()
    call.awaiting_reply = True
    assert not call.quiet()  # the employee asked something; the persona hasn't answered
    call.awaiting_reply = False
    call.play_end = app.time.monotonic() + 2
    assert not call.quiet()  # the persona is still speaking


# -- swapping ----------------------------------------------------------------------------


def test_swap_carries_the_conversation_and_the_microphone():
    reset_fakes()

    async def scenario():
        call = make_call()
        call.sonic = await call.start_stream([])
        old = call.sonic
        call.heard("persona", "Hello, I want a refund.")
        call.heard("employee", "I can help with that.")  # saves the persona's line
        await call.mic(QUIET_FRAME)  # silence before speaking: kept as pre-roll
        await call.mic(LOUD_FRAME)  # the employee starts a new sentence, not transcribed yet
        await call.swap("renew")
        await asyncio.sleep(0)  # the old stream closes in the background
        new = call.sonic
        assert new is not old and old.closed
        assert new.history[0][0] == "USER"
        assert ("ASSISTANT", "Hello, I want a refund.") in new.history
        assert ("USER", "I can help with that.") in new.history  # the half-said line is saved
        assert new.frames == [QUIET_FRAME, LOUD_FRAME]  # untranscribed words replayed
        await call.mic(QUIET_FRAME)
        assert new.frames[-1] == QUIET_FRAME and old.frames[-1] == LOUD_FRAME
        assert not new.texts  # a planned swap asks nothing of the persona
        call.closed.set()

    asyncio.run(scenario())


def test_audio_during_a_swap_is_held_then_replayed_in_order():
    reset_fakes()

    async def scenario():
        call = make_call()
        call.sonic = await call.start_stream([])
        FakeStream.open_delay = 0.2
        swap = asyncio.create_task(call.swap("renew"))
        await asyncio.sleep(0.05)
        assert call.swapping
        frames = [QUIET_FRAME, LOUD_FRAME, LOUD_FRAME]  # speech starting mid-swap: sent once
        for f in frames:
            await call.mic(f)
        await swap
        assert call.sonic.frames == frames and not call.swapping
        call.closed.set()

    asyncio.run(scenario())


def test_transcribed_words_are_not_replayed():
    reset_fakes()

    async def scenario():
        call = make_call()
        call.sonic = await call.start_stream([])
        await call.mic(LOUD_FRAME)
        await call.on_event({"textOutput": {"role": "USER", "content": "I can help."}}, call.sonic)
        await call.swap("renew")
        assert call.sonic.frames == []
        call.closed.set()

    asyncio.run(scenario())


def test_events_from_a_replaced_stream_are_ignored_but_its_usage_counts():
    reset_fakes()

    async def scenario():
        call = make_call()
        call.sonic = await call.start_stream([])
        old = call.sonic
        await call.swap("renew")
        await call.on_event({"textOutput": {"role": "USER", "content": "ghost line"}}, old)
        assert call.buffer == []
        await call.on_event({"usageEvent": {"totalInputTokens": 5, "details": {}}}, old)
        assert old.usage["in"] == 5
        call.closed.set()

    asyncio.run(scenario())


def test_a_failed_planned_swap_keeps_the_call_on_the_old_stream():
    reset_fakes()

    async def scenario():
        call = make_call()
        call.sonic = await call.start_stream([])
        old = call.sonic
        FakeStream.fail_opens = 2  # both attempts fail
        await call.swap("renew")
        assert call.sonic is old and not old.closed and not call.closed.is_set()
        assert call.swap_failed_at > 0
        call.closed.set()

    asyncio.run(scenario())


def test_a_dropped_stream_is_recovered_with_a_resume_cue():
    reset_fakes()

    async def scenario():
        call = make_call(resumeCue="[carry on]")
        call.sonic = await call.start_stream([])
        dropped = call.sonic
        call.heard("persona", "It is SN eight four")
        dropped.error = "ValidationException: Invalid input request"
        dropped.stop.set()  # Sonic ends the stream mid-call
        for _ in range(50):
            await asyncio.sleep(0.01)
            if call.sonic is not dropped and not call.swapping:
                break
        assert call.sonic is not dropped and call.recoveries == 1
        assert ("ASSISTANT", "It is SN eight four") in call.sonic.history
        assert call.sonic.texts == [("USER", "[carry on]")]
        assert not call.closed.is_set()
        call.closed.set()

    asyncio.run(scenario())


def test_too_many_drops_end_the_call():
    reset_fakes()

    async def scenario():
        call = make_call()
        call.sonic = await call.start_stream([])
        call.recoveries = app.MAX_RECOVERIES
        call.sonic.stop.set()
        await asyncio.wait_for(call.closed.wait(), 1)
        assert call.end_reason == "error"

    asyncio.run(scenario())


def test_a_failed_recovery_ends_the_call():
    reset_fakes()

    async def scenario():
        call = make_call()
        call.sonic = await call.start_stream([])
        FakeStream.fail_opens = 2
        call.sonic.stop.set()
        await asyncio.wait_for(call.closed.wait(), 1)
        assert call.end_reason == "error"

    asyncio.run(scenario())
