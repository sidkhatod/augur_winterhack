"""AI-drafted SOAP-style summary for the counsellor, built only from the evidence."""
from __future__ import annotations

import json
import logging

from shared import llm

log = logging.getLogger("augur")

SCHEMA = {
    "type": "object",
    "properties": {
        "subjective": {"type": "string"},
        "objective": {"type": "string"},
        "assessment": {"type": "string"},
        "plan": {"type": "string"},
    },
    "required": ["subjective", "objective", "assessment", "plan"],
    "additionalProperties": False,
}

PROMPT = """You draft a short SOAP-style note to help a campus counsellor prepare for a first
conversation with a student flagged by a wellbeing app. Use ONLY the evidence given.

- subjective: themes the student has expressed (emotions, topics, thinking patterns), 1-2 sentences.
  Do not quote the student.
- objective: the measured check-in facts with numbers and dates (means, trends), 1-3 sentences.
- assessment: why the app flagged them, in plain words. NO diagnosis, NO disorder names,
  NO risk scores beyond the tier given. 1-2 sentences.
- plan: 2-3 concrete, gentle suggestions for the counsellor's outreach (e.g. warm check-in message,
  ask about sleep and exams, offer a session). 1-3 sentences.
Be factual and kind. This is a draft the counsellor will edit."""


def draft(student_name: str, reports: dict, evaluation: dict) -> dict:
    evidence = {
        "student": student_name,
        "tier": evaluation["tier"],
        "rules_fired": [f["explain"] for f in evaluation["fired"]],
        "signals": {k: v for k, v in reports.items() if k in ("mood", "sleep_hours", "social_contact", "stress", "energy",
                                                                 "motivation", "academic_load")},
        "engagement": reports.get("engagement"),
        "text_themes": reports.get("text"),
    }
    try:
        out = llm.chat_json(PROMPT, json.dumps(evidence), SCHEMA, "record_soap")
        return {k: str(out.get(k, ""))[:700] for k in ("subjective", "objective", "assessment", "plan")} | {
            "label": "AI draft - for counsellor review"}
    except Exception:  # noqa: BLE001 - the flag still shows its rule explanations
        log.warning("soap draft failed")
        return {"subjective": "", "objective": "", "assessment": "; ".join(f["explain"] for f in evaluation["fired"]),
                "plan": "", "label": "Draft unavailable - see the rules that fired"}
