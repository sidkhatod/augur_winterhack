"""Layer 1: structured text features from a journal entry or chat message.

Output is a closed vocabulary (see shared.models) so it can be counted and audited.
"""
from __future__ import annotations

import logging

from shared import llm
from shared.models import DISTORTIONS, EMOTIONS, TOPICS, TextFeatures

log = logging.getLogger("augur")

SCHEMA = {
    "type": "object",
    "properties": {
        "emotions": {"type": "array", "items": {"type": "string", "enum": EMOTIONS}, "maxItems": 3},
        "intensity": {"type": "integer", "minimum": 1, "maximum": 5},
        "distortions": {"type": "array", "items": {"type": "string", "enum": DISTORTIONS}, "maxItems": 3},
        "topics": {"type": "array", "items": {"type": "string", "enum": TOPICS}, "maxItems": 3},
        "risk_language": {"type": "boolean"},
    },
    "required": ["emotions", "intensity", "distortions", "topics", "risk_language"],
    "additionalProperties": False,
}

PROMPT = """You label short texts written by college students in India (English, Hindi or Hinglish)
for a wellbeing app. Call record_features with:
- emotions: up to 3 from the allowed list that the writer is expressing.
- intensity: 1 (mild) to 5 (overwhelming), for the strongest emotion.
- distortions: CBT cognitive distortions clearly present, else an empty list.
  catastrophising = expecting the worst; all_or_nothing = black-and-white thinking;
  mind_reading = assuming others' thoughts; overgeneralising = "always/never" from one event;
  should_statements = rigid musts; personalisation = blaming self for outside events;
  labelling = global negative label ("I'm useless"); emotional_reasoning = "I feel it so it's true".
- topics: up to 3 from the allowed list.
- risk_language: true if the text mentions death, dying, self-harm or not wanting to exist.
Label only what is in the text. Do not diagnose."""


def extract(text: str) -> dict:
    if not text or not text.strip():
        return TextFeatures().model_dump()
    out = llm.chat_json(PROMPT, text, SCHEMA, "record_features")
    feats = TextFeatures(
        emotions=[e for e in out.get("emotions", []) if e in EMOTIONS][:3],
        intensity=int(out.get("intensity", 1)),
        distortions=[d for d in out.get("distortions", []) if d in DISTORTIONS][:3],
        topics=[t for t in out.get("topics", []) if t in TOPICS][:3],
        risk_language=bool(out.get("risk_language", False)),
    )
    return feats.model_dump()


def safe_extract(text: str) -> dict | None:
    try:
        return extract(text)
    except Exception:  # noqa: BLE001 - features are optional; never block a check-in on them
        log.warning("feature extraction failed")
        return None
