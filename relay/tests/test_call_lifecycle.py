"""Every leg reports how it ended, even one that couldn't start, so a call never holds its
minutes and a live-call slot after it's gone. A new leg the browser never moved to says so,
and every report names its leg, so the app can tell which leg carries the call. Fake
streams, browser and app: no AWS."""

import asyncio
import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from test_handover import make_call, until  # noqa: E402
from test_stream_renewal import FakeStream, reset_fakes  # noqa: E402


def ends(log):
    return [body for kind, body in log if kind == "end"]


def run(scenario):
    reset_fakes()
    asyncio.run(scenario())


def test_a_call_that_cant_reach_sonic_still_reports_its_end():
    async def scenario():
        log: list = []
        call, browser = make_call(log, leg=1)
        FakeStream.fail_opens = 1
        with pytest.raises(RuntimeError):
            await asyncio.wait_for(call.run(), 3)
        assert call.end_reason == "error"
        assert [e["leg"] for e in ends(log)] == [1]  # reported, so its minutes are freed
        assert "unused" not in ends(log)[0]
        assert "ready" not in browser.events() and "ended" not in browser.events()

    run(scenario)


def test_a_failed_opening_cue_stops_every_task_and_reports_the_end():
    class CueFails(FakeStream):
        async def text_block(self, role, text, interactive):
            raise RuntimeError("sonic refused the cue")

    async def scenario():
        log: list = []
        call, browser = make_call(log, leg=1, cue="Say hello.")
        call.new_stream = lambda: CueFails(call)
        before = asyncio.all_tasks()
        with pytest.raises(RuntimeError):
            await asyncio.wait_for(call.run(), 3)
        await asyncio.sleep(0)
        assert len(ends(log)) == 1
        left = [t for t in asyncio.all_tasks() - before if not t.done() and t is not asyncio.current_task()]
        assert left == []  # the browser reader, clock, renewer and handover tasks are all stopped

    run(scenario)


def test_a_new_leg_the_browser_never_moved_to_says_so():
    async def scenario():
        log: list = []
        call, browser = make_call(log, leg=2, continuation=True, cue=None, secondsUsed=1500)
        task = asyncio.create_task(call.run())
        assert await until(lambda: "ready" in browser.events())
        browser.inbox.put_nowait({"type": "websocket.disconnect"})  # the browser gave the handover up
        await asyncio.wait_for(task, 3)
        assert ends(log) == [{"sessionId": "s1", "seconds": ends(log)[0]["seconds"], "leg": 2, "unused": True}]
        assert "ended" not in browser.events()  # the call goes on in the leg before

    run(scenario)


def test_a_new_leg_the_browser_moved_to_reports_normally():
    async def scenario():
        log: list = []
        call, browser = make_call(log, leg=2, continuation=True, cue=None, secondsUsed=1500)
        task = asyncio.create_task(call.run())
        assert await until(lambda: "ready" in browser.events())
        browser.inbox.put_nowait({"type": "websocket.receive", "bytes": bytes(3200)})  # the microphone moved here
        browser.say({"type": "end"})
        await asyncio.wait_for(task, 3)
        report = ends(log)[0]
        assert report["leg"] == 2 and "unused" not in report and report["seconds"] >= 1500
        assert "ended" in browser.events()

    run(scenario)
