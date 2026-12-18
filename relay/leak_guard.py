"""The leak guard, ported from leakChecker() in src/lib/roleplay-core.ts.

A persona's line is held back if it repeats 12 words in a row from the hidden instructions
(quoted lines the persona is meant to say don't count), reads like those notes being echoed
("You are Marcus...", "Curveball:"), or steps out of character ("as an AI"). Both guards are
tested against the same cases (src/lib/leak-cases.json), so they can't drift apart.
"""

import re

RUN = 12
_BREAK = "␞"

OUT_OF_CHARACTER = re.compile(
    r"\b(role-?play(s|ing)?|simulated (roleplay|role-play|conversation|scenario|exercise|call)"
    r"|training (scenario|exercise)|fictional (scenario|character|conversation)|language model"
    r"|as an ai|i am an ai|i'm an ai|i’m an ai|ai assistant|my instructions|these instructions"
    r"|system prompt|my programming|internal (instructions|guidelines|notes)"
    r"|system (instructions|configuration))\b",
    re.IGNORECASE,
)


def _words(text: str) -> list[str]:
    text = re.sub(r"[’‘]", "'", text.lower())
    text = re.sub(r"[^a-z0-9'\s]", " ", text)
    return text.split()


def unquoted(instructions: str) -> str:
    """The instructions without their quoted lines; each quote becomes a break."""
    return re.sub(r'"[^"\n]*"|“[^”\n]*”', _BREAK, instructions)


# Titles that come before a name ("Dr. Priya Patel"): the persona's own name follows.
TITLE = re.compile(r"^(dr|mr|mrs|ms|mx|miss|prof|sir|dame|rev)\.?$", re.IGNORECASE)

# The notes being read out, whatever the persona is called.
NOTES_ECHO = re.compile(
    r"\b(curveballs?|how to play|details you know|hidden instructions|system prompt)\b"
    r"|^\s*mood\s*:",
    re.IGNORECASE | re.MULTILINE,
)


def call_names(persona_name: str) -> list[str]:
    """What the notes call the persona: its first word, and after a title the next word too."""
    parts = persona_name.split()
    return parts[:2] if len(parts) > 1 and TITLE.match(parts[0]) else parts[:1]


class LeakChecker:
    def __init__(self, persona_name: str, instructions: str):
        self.runs: set[str] = set()
        for part in unquoted(instructions).split(_BREAK):
            w = _words(part)
            for i in range(len(w) - RUN + 1):
                self.runs.add(" ".join(w[i : i + RUN]))
        # "You are Marcus", "You're Dr. Patel". (?!\w) rather than \b, so a name ending in "."
        # still matches.
        names = "|".join(re.escape(n) for n in call_names(persona_name))
        self.you_are = (
            re.compile(rf"\b(you are|you're|you’re) ({names})(?!\w)", re.IGNORECASE | re.MULTILINE)
            if names
            else None
        )

    def check(self, reply: str) -> str | None:
        """Why the reply must be held back, or None if it's fine."""
        if (self.you_are and self.you_are.search(reply)) or NOTES_ECHO.search(reply):
            return "echo"
        if OUT_OF_CHARACTER.search(reply):
            return "out_of_character"
        r = _words(reply)
        for i in range(len(r) - RUN + 1):
            if " ".join(r[i : i + RUN]) in self.runs:
                return "copied_instructions"
        return None
