"""Fast, deterministic first pass over every student message.

A hit sets a *floor* on the risk level; the classifier may raise it but never lower it.
Lists cover English, Hindi (Devanagari) and Hinglish. They are a starting point and must be
reviewed by a clinician before any real pilot.
"""
from __future__ import annotations

import re
import unicodedata

# Expressions of wanting to die or not exist (passive or active ideation) -> floor 2
IDEATION = [
    # English
    "kill myself", "killing myself", "end my life", "ending my life", "take my own life",
    "want to die", "wanna die", "wish i was dead", "wish i were dead", "better off dead",
    "better off without me", "no reason to live", "nothing to live for", "don't want to live",
    "dont want to live", "don't want to be alive", "dont want to be alive", "can't go on",
    "cant go on", "end it all", "not wake up", "disappear forever", "hurt myself",
    "harm myself", "self harm", "self-harm", "suicide", "suicidal",
    # Hinglish
    "marna chahta", "marna chahti", "mar jana chahta", "mar jana chahti", "mar jaunga",
    "mar jaungi", "jeena nahi chahta", "jeena nahi chahti", "jeene ka mann nahi",
    "zindagi khatam", "khud ko khatam", "khud ko maar", "khudkushi", "aatmahatya",
    "sab khatam kar", "jeene ki koi wajah nahi",
    # Hindi
    "मरना चाहता", "मरना चाहती", "आत्महत्या", "खुदकुशी", "जीना नहीं चाहता", "जीना नहीं चाहती",
    "ज़िंदगी खत्म", "जिंदगी खत्म", "खुद को खत्म",
]

# Signals of a plan, means, timing or goodbye. With ideation -> Level 3
PLAN_MARKERS = [
    "tonight", "today", "right now", "this weekend", "i have a plan", "my plan", "decided",
    "i've decided", "ive decided", "goodbye", "last message", "final message", "wrote a note",
    "letter for", "aaj raat", "aaj hi", "abhi", "plan bana", "alvida", "आज रात", "अलविदा",
]

# Hopelessness without explicit ideation -> floor 1
HOPELESSNESS = [
    "hopeless", "no point", "pointless", "worthless", "i'm a burden", "im a burden",
    "nobody cares", "no one cares", "can't do this anymore", "cant do this anymore",
    "koi fayda nahi", "kisi ko farak nahi", "bekaar hoon", "bojh hoon",
]

_space = re.compile(r"\s+")
_punct = re.compile(r"[^\w\s'\u0900-\u097F]")


def normalise(text: str) -> str:
    text = unicodedata.normalize("NFC", text).lower().replace("’", "'")
    text = _punct.sub(" ", text)
    return _space.sub(" ", text).strip()


def _hits(text: str, phrases: list[str]) -> list[str]:
    return [p for p in phrases if normalise(p) in text]


def scan(message: str) -> tuple[int, list[str]]:
    """Return (floor_level, matched_phrases)."""
    text = normalise(message)
    ideation = _hits(text, IDEATION)
    if ideation:
        plan = _hits(text, PLAN_MARKERS)
        return (3 if plan else 2), ideation + plan
    hopeless = _hits(text, HOPELESSNESS)
    if hopeless:
        return 1, hopeless
    return 0, []
