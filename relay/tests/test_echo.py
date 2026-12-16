"""On a phone speaker the microphone can pick up the persona's own voice, and Sonic transcribes
it as the employee. Such a line is kept out of the transcript (and the score), and its caption
is taken back. Real replies, read-backs said after the persona finished, and short answers are
always kept. Fake streams and browser: no AWS."""

import asyncio
import json
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from app import is_echo  # noqa: E402
from test_stream_renewal import LOUD_FRAME, make_call, reset_fakes  # noqa: E402

PERSONA = "Excuse me? Why are you repeating me? I am the one who has been sent two broken laptops in a row."


# -- the comparison ----------------------------------------------------------------------


def test_an_exact_echo():
    assert is_echo("why are you repeating me", [PERSONA])


def test_a_partial_echo_with_a_misheard_word():
    assert is_echo("i am the one who has been sent too broken laptops", [PERSONA])


def test_an_echo_across_two_persona_lines():
    assert is_echo("not in the mood for games my order number", [
        "Look, I am not in the mood for games.", "My order number is NW forty eight two thirteen.",
    ])


def test_a_real_reply_that_shares_some_words_is_kept():
    assert not is_echo("i am sorry you were sent two broken laptops let me fix that", [PERSONA])


def test_short_answers_are_never_echoes():
    assert not is_echo("repeating me", [PERSONA])
    assert not is_echo("yes", [PERSONA])


def test_nothing_to_compare_with():
    assert not is_echo("why are you repeating me", [])


# -- in a call ---------------------------------------------------------------------------


def run(scenario):
    reset_fakes()
    asyncio.run(scenario())


def test_an_echo_over_the_persona_is_dropped_and_its_caption_taken_back():
    async def scenario():
        call = make_call()
        call.heard("persona", PERSONA)
        call.play_end = time.monotonic() + 3  # the persona's audio is still playing
        await call.mic(LOUD_FRAME)  # the microphone hears it
        call.heard("employee", "why are you repeating me")
        call.heard("persona", "What is wrong with you?")  # saves (or drops) the employee line
        await asyncio.sleep(0)
        saved = [call.lines.get_nowait() for _ in range(call.lines.qsize())]
        assert saved == [("persona", PERSONA)]
        assert ("employee", "why are you repeating me") not in call.transcript
        sent = [json.loads(m) for m in call.ws.sent if isinstance(m, str)]
        assert {"type": "drop-caption", "text": "why are you repeating me"} in sent
        call.closed.set()

    run(scenario)


def test_a_read_back_after_the_persona_finished_is_kept():
    async def scenario():
        call = make_call()
        call.heard("persona", "My order number is NW forty eight two thirteen.")
        call.play_end = time.monotonic() - 1  # her audio has finished
        await call.mic(LOUD_FRAME)  # the employee speaks after her
        call.heard("employee", "so your order number is NW forty eight two thirteen")
        call.heard("persona", "Yes.")
        saved = [call.lines.get_nowait() for _ in range(call.lines.qsize())]
        assert ("employee", "so your order number is NW forty eight two thirteen") in saved
        call.closed.set()

    run(scenario)


def test_only_speech_since_the_last_line_counts():
    async def scenario():
        call = make_call()
        call.heard("persona", PERSONA)
        call.play_end = time.monotonic() + 3
        await call.mic(LOUD_FRAME)  # spoken over her...
        call.heard("employee", "sorry go on")  # ...but that was this (short, kept) line
        call.heard("persona", "Why are you repeating me?")
        call.play_end = time.monotonic() - 1
        call.heard("employee", "why are you repeating me")  # nothing said over her audio since
        call.heard("persona", "Fine.")
        saved = [call.lines.get_nowait() for _ in range(call.lines.qsize())]
        assert ("employee", "sorry go on") in saved
        assert ("employee", "why are you repeating me") in saved
        call.closed.set()

    run(scenario)
