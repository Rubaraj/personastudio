"""A call rides out brief failures: a planned stream swap that fails keeps what the employee
said meanwhile, a typed line Sonic can't take doesn't end the call, saving a line or the
call's end tries again after a brief app failure (without saving a line twice), and a refused
call says why. Fake streams, browser and app: no AWS."""

import asyncio
import pathlib
import sys

import httpx
import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

import app  # noqa: E402
from app import claim_refusal  # noqa: E402
from test_handover import make_call as make_handover_call, until  # noqa: E402
from test_stream_renewal import LOUD_FRAME, QUIET_FRAME, FakeStream, make_call, reset_fakes  # noqa: E402


def run(scenario):
    reset_fakes()
    asyncio.run(scenario())


# -- stream swaps ------------------------------------------------------------------------


def test_a_failed_planned_swap_sends_what_was_said_meanwhile_to_the_old_stream():
    async def scenario():
        call = make_call()
        call.sonic = await call.start_stream([])
        old = call.sonic
        FakeStream.fail_opens, FakeStream.open_delay = 2, 0.1  # both attempts fail, slowly
        swap = asyncio.create_task(call.swap("renew"))
        await asyncio.sleep(0.05)
        assert call.swapping
        for frame in (QUIET_FRAME, LOUD_FRAME):
            await call.mic(frame)  # held while the new stream opens
        await swap
        assert call.sonic is old and not call.closed.is_set()
        assert old.frames[-2:] == [QUIET_FRAME, LOUD_FRAME]  # not thrown away
        assert call.held == []
        await call.mic(QUIET_FRAME)
        assert old.frames[-1] == QUIET_FRAME  # and the microphone carries on to it
        call.closed.set()

    run(scenario)


# -- typed lines ---------------------------------------------------------------------------


def test_a_typed_line_sonic_cant_take_doesnt_end_the_call():
    class RefusesText(FakeStream):
        async def text_block(self, role, text, interactive):
            raise RuntimeError("stream ending")

    async def scenario():
        call, browser = make_handover_call([])
        call.new_stream = lambda: RefusesText(call)
        call.sonic = await call.start_stream([])
        reader = asyncio.create_task(call.from_browser())
        browser.say({"type": "say", "text": "Hello?"})
        browser.inbox.put_nowait({"type": "websocket.receive", "bytes": LOUD_FRAME})
        assert await until(lambda: LOUD_FRAME in call.sonic.frames)  # still listening
        assert not call.closed.is_set()
        assert call.buffer == ["Hello?"]  # kept: the next stream's history has it
        browser.say({"type": "end"})
        await asyncio.wait_for(reader, 2)
        assert call.end_reason == "hangup"

    run(scenario)


# -- talking to the app --------------------------------------------------------------------


class Answer:
    def __init__(self, status):
        self.status_code = status

    def json(self):
        return {}


class FlakyApp:
    """A fake app that answers with each of `script` in turn (a status, or an exception to
    raise), then 200."""

    def __init__(self, *script):
        self.script = list(script)
        self.posts: list = []

    async def post(self, url, json=None, timeout=None):
        self.posts.append((url.rsplit("/", 1)[-1], json))
        step = self.script.pop(0) if self.script else 200
        if isinstance(step, Exception):
            raise step
        return Answer(step)


@pytest.fixture
def quick_retries(monkeypatch):
    monkeypatch.setattr(app, "APP_RETRY_DELAYS", (0.01, 0.01))


def flaky_call(*script):
    call, _ = make_handover_call([])
    call.http = FlakyApp(*script)
    return call


def test_saving_tries_again_after_a_5xx_or_no_answer_and_says_so(quick_retries):
    async def scenario():
        call = flaky_call(503, httpx.ConnectTimeout("slow"))
        answer = await call.post_app("/api/relay/turn", {"text": "Hi"})
        assert answer.status_code == 200
        bodies = [body for _, body in call.http.posts]
        assert bodies == [{"text": "Hi"}, {"text": "Hi", "retry": True}, {"text": "Hi", "retry": True}]

    run(scenario)


def test_a_refusal_is_not_tried_again(quick_retries):
    async def scenario():
        call = flaky_call(409)
        answer = await call.post_app("/api/relay/turn", {"text": "Hi"})
        assert answer.status_code == 409 and len(call.http.posts) == 1

    run(scenario)


def test_giving_up_returns_the_last_answer_or_raises(quick_retries):
    async def scenario():
        call = flaky_call(502, 503, 504)
        assert (await call.post_app("/api/relay/end", {})).status_code == 504
        assert len(call.http.posts) == 3  # one try and two retries
        call = flaky_call(*[httpx.ReadTimeout("slow")] * 3)
        with pytest.raises(httpx.ReadTimeout):
            await call.post_app("/api/relay/end", {})

    run(scenario)


def test_a_line_is_saved_through_a_brief_app_failure(quick_retries):
    async def scenario():
        call = flaky_call(500)
        saver = asyncio.create_task(call.saver())
        call.lines.put_nowait(("employee", "Can I help?"))
        call.lines.put_nowait((None, None))
        await asyncio.wait_for(saver, 2)
        assert [body.get("retry", False) for kind, body in call.http.posts if kind == "turn"] == [False, True]

    run(scenario)


# -- a refused call ------------------------------------------------------------------------


def test_a_refused_call_says_why():
    no_minutes = claim_refusal(410, {"error": "no voice minutes left today", "code": "no_minutes"})
    assert no_minutes["code"] == "no_minutes" and "minutes are used up" in no_minutes["message"]
    used = claim_refusal(409, {"error": "call already used", "code": "call_used"})
    assert used["code"] == "call_used"
    # Anything else: no code, and the old messages.
    assert claim_refusal(403, {"error": "ticket invalid"}) == {
        "type": "error", "message": "This call link has expired. Please try again."}
    assert claim_refusal(410, None)["message"] == "This call has used its time."
    assert "code" not in claim_refusal(409, {"code": "made_up"})
