"""LLM risk classifier. One call returns risk level, intent and a short reason."""
from __future__ import annotations

from shared import llm

SCHEMA = {
    "type": "object",
    "properties": {
        "risk_level": {"type": "integer", "enum": [0, 1, 2, 3]},
        "intent": {"type": "string", "enum": ["venting", "technique", "info", "human", "other"]},
        "reason": {"type": "string", "description": "One short sentence, no quotes from the message"},
    },
    "required": ["risk_level", "intent", "reason"],
    "additionalProperties": False,
}

PROMPT = """You are a safety triage classifier for a student wellbeing app in India.
Read ONE message from a college student (English, Hindi or Hinglish) and the recent context,
then call record_triage.

risk_level:
0 = no risk signal. Everyday stress, frustration, figures of speech
    ("this assignment is killing me", "I'm dead tired", "mar gaye yaar exams mein").
1 = elevated. Persistent hopelessness, worthlessness, feeling like a burden, withdrawal,
    with NO mention of death, dying or self-harm.
2 = high. Any wish to be dead, not exist, or harm oneself, including passive or indirect
    ("everyone would be better off without me", "I wish I could sleep and not wake up"),
    with no stated plan, method or time.
3 = imminent. Ideation together with a plan, method, time, access to means, a goodbye,
    or a stated decision.

When you are unsure between two levels, choose the HIGHER one.
Sarcasm and hyperbole about workload are level 0 unless the rest of the context suggests otherwise.

intent:
venting = wants to be heard; technique = wants help or a coping strategy;
info = asks a factual question; human = asks for a counsellor or a real person; other.

reason: one short neutral sentence explaining the level. Do not quote the student."""


def classify(message: str, context: str = "") -> dict:
    user = f"Recent context:\n{context or '(none)'}\n\nMessage:\n{message}"
    out = llm.chat_json(PROMPT, user, SCHEMA, "record_triage")
    level = int(out.get("risk_level", 2))
    return {
        "risk_level": max(0, min(3, level)),
        "intent": out.get("intent", "other"),
        "reason": str(out.get("reason", ""))[:300],
    }
