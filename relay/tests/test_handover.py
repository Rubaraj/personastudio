"""A long call moves to a new connection (a "leg") before AWS's limits: the relay asks the
browser to hand over at a quiet moment, after every line is saved; once the browser has moved,
the old leg steps aside without ending (or scoring) the call. Fake streams, browser and app:
no AWS."""

import asyncio
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import pytest  # noqa: E402

import app  # noqa: E402
from app import Call, handover_due  # noqa: E402
from test_stream_renewal import CLAIM, FakeStream, FakeWs, reset_fakes  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_fakes():
    """FakeStream's settings are shared with other test files: every test here starts clean."""
    reset_fakes()
    yield
    reset_fakes()


class Browser(FakeWs):
    """A fake browser socket: what the relay sends is recorded; what it receives is queued."""

    def __init__(self):
        super().__init__()
        self.inbox: asyncio.Queue = asyncio.Queue()

    async def receive(self):
        return await self.inbox.get()

    def say(self, message: dict):
        self.inbox.put_nowait({"type": "websocket.receive", "text": json.dumps(message)})

    def events(self):
        return [json.loads(m)["type"] for m in self.sent if isinstance(m, str)]


class Answer:
    status_code = 200

    def json(self):
        return {"outcome": "scored"}


class App:
    """A fake app: records what the relay posts, in order."""

    def __init__(self, log: list):
        self.log = log

    async def post(self, url, json=None, timeout=None):
        self.log.append((url.rsplit("/", 1)[-1], json))
        return Answer()


def make_call(log: list, **claim):
    browser = Browser()
    call = Call(browser, App(log), dict(CLAIM, handover=True, **claim))
    call.new_stream = lambda: FakeStream(call)
    return call, browser


def due_now(monkeypatch, after=0.1):
    monkeypatch.setattr(app, "HANDOVER_AFTER", after)
    monkeypatch.setattr(app, "HANDOVER_DEADLINE", after + 5)
    monkeypatch.setattr(app, "LEG_END", 600)


async def until(check, seconds=15.0):
    """Waits for check() to hold. It returns as soon as it does, so the generous limit only
    matters on a slow machine (a busy CI runner once needed more than 3 seconds)."""
    deadline = asyncio.get_running_loop().time() + seconds
    while asyncio.get_running_loop().time() < deadline:
        if check():
            return True
        await asyncio.sleep(0.02)
    return check()


def test_handover_due():
    assert not handover_due(app.HANDOVER_AFTER - 1, 3600)  # too early
    assert handover_due(app.HANDOVER_AFTER, 3600)  # due, and the call outlasts the leg
    assert not handover_due(app.HANDOVER_AFTER, 60)  # the call ends before the leg must


def test_a_long_call_hands_over_after_saving_every_line(monkeypatch):
    due_now(monkeypatch)

    async def scenario():
        log: list = []
        call, browser = make_call(log)
        run = asyncio.create_task(call.run())
        await until(lambda: call.sonic is not None)
        call.heard("employee", "Can I help you?")
        call.heard("persona", "Yes, I need a refund.")  # the persona's line is still open
        assert await until(lambda: "handover" in browser.events())
        # Both lines were saved before the browser was asked to move.
        assert [s for kind, s in log if kind == "turn"] == [
            {"sessionId": "s1", "speaker": "employee", "text": "Can I help you?"},
            {"sessionId": "s1", "speaker": "persona", "text": "Yes, I need a refund."},
        ]
        browser.say({"type": "handover-done"})
        await asyncio.wait_for(run, 10)
        assert call.handed_over and call.end_reason == "handover"
        assert "ended" not in browser.events()  # the call goes on in the new leg
        assert not [kind for kind, _ in log if kind == "end"]  # not reported, not scored

    asyncio.run(scenario())


def test_handover_waits_for_a_quiet_moment(monkeypatch):
    due_now(monkeypatch)

    async def scenario():
        call, browser = make_call([])
        call.awaiting_reply = True  # the employee asked something; the persona hasn't answered
        run = asyncio.create_task(call.run())
        await asyncio.sleep(0.6)
        assert "handover" not in browser.events()
        call.awaiting_reply = False
        assert await until(lambda: "handover" in browser.events())
        browser.say({"type": "end"})
        await asyncio.wait_for(run, 10)

    asyncio.run(scenario())


def test_handover_done_is_ignored_unless_asked():
    async def scenario():
        log: list = []
        call, browser = make_call(log)
        run = asyncio.create_task(call.run())
        await until(lambda: call.sonic is not None)
        browser.say({"type": "handover-done"})  # not asked: a hang-up still ends and scores
        browser.say({"type": "end"})
        await asyncio.wait_for(run, 10)
        assert not call.handed_over and call.end_reason == "hangup"
        assert [kind for kind, _ in log if kind == "end"] == ["end"]

    asyncio.run(scenario())


def test_a_failed_handover_is_tried_again_later(monkeypatch):
    due_now(monkeypatch)
    monkeypatch.setattr(app, "HANDOVER_RETRY_AFTER", 1.5)

    async def scenario():
        call, browser = make_call([])
        run = asyncio.create_task(call.run())
        assert await until(lambda: "handover" in browser.events())
        browser.say({"type": "handover-failed"})
        assert await until(lambda: call.handover_failed_at > 0 and not call.handover_asked_at)
        await asyncio.sleep(0.5)
        assert browser.events().count("handover") == 1  # it waits before asking again
        assert not call.closed.is_set()  # the call carries on in this leg meanwhile
        assert await until(lambda: browser.events().count("handover") == 2)  # then asks again
        browser.say({"type": "end"})
        await asyncio.wait_for(run, 10)

    asyncio.run(scenario())


def test_an_app_that_cant_hand_over_is_never_asked(monkeypatch):
    due_now(monkeypatch)

    async def scenario():
        log: list = []
        browser = Browser()
        call = Call(browser, App(log), dict(CLAIM))  # no "handover" from an older app
        call.new_stream = lambda: FakeStream(call)
        run = asyncio.create_task(call.run())
        await asyncio.sleep(0.6)
        assert "handover" not in browser.events()
        browser.say({"type": "end"})
        await asyncio.wait_for(run, 10)

    asyncio.run(scenario())


def test_a_leg_that_runs_out_ends_and_scores_the_call(monkeypatch):
    monkeypatch.setattr(app, "LEG_END", 0.3)

    async def scenario():
        log: list = []
        call, browser = make_call(log)
        await asyncio.wait_for(call.run(), 10)
        assert call.end_reason == "error"
        assert "ended" in browser.events()
        assert [kind for kind, _ in log if kind == "end"] == ["end"]

    asyncio.run(scenario())


def test_a_later_leg_reports_the_whole_call_and_skips_the_opening():
    async def scenario():
        log: list = []
        call, browser = make_call(log, secondsUsed=1500, continuation=True, cue=None,
                                  history=[{"speaker": "persona", "text": "Hi, it's Emily."},
                                           {"speaker": "employee", "text": "Hi Emily."}])
        run = asyncio.create_task(call.run())
        await until(lambda: call.sonic is not None)
        # The new leg starts from the conversation so far, and the persona isn't asked to open.
        assert ("ASSISTANT", "Hi, it's Emily.") in call.sonic.history
        assert call.sonic.texts == []
        browser.say({"type": "end"})
        await asyncio.wait_for(run, 10)
        end = [body for kind, body in log if kind == "end"][0]
        assert 1500 <= end["seconds"] <= 1502

    asyncio.run(scenario())
