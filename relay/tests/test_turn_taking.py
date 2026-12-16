"""The call's turn-taking setting comes from the claim, and only Nova Sonic's three values pass."""

import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from app import Call  # noqa: E402

CLAIM = {"sessionId": "s1", "guard": {"personaName": "Emily", "instructions": "Stay calm."}}


@pytest.mark.parametrize(
    ("given", "expected"),
    [("HIGH", "HIGH"), ("low", "LOW"), ("MEDIUM", "MEDIUM"), (None, "MEDIUM"), ("FASTEST", "MEDIUM")],
)
def test_turn_taking(given, expected):
    claim = dict(CLAIM, **({"turnTaking": given} if given else {}))
    assert Call(None, None, claim).turn_taking == expected
