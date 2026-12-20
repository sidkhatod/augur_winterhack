"""Layer 2: the companion, a Strands agent built fresh per request.

Tools are closures bound to ONE student, so the model can never request another student's data.
"""
from __future__ import annotations

import os

from strands import Agent, tool

from shared import db, llm

from . import library

_PROMPT_PATH = os.path.join(os.path.dirname(__file__), "prompts", "system.md")
with open(_PROMPT_PATH, encoding="utf-8") as _f:
    SYSTEM_PROMPT = _f.read()


def to_strands_messages(history: list[dict]) -> list[dict]:
    msgs = []
    for m in history:
        role = "assistant" if m["role"] == "assistant" else "user"
        if msgs and msgs[-1]["role"] == role:  # keep strict user/assistant alternation
            msgs[-1]["content"][0]["text"] += "\n" + m["text"]
        else:
            msgs.append({"role": role, "content": [{"text": m["text"]}]})
    if msgs and msgs[0]["role"] == "assistant":
        msgs = msgs[1:]
    return msgs


def build_companion(student: dict, history: list[dict], context: str, on_request_human=None,
                    trace: dict | None = None) -> Agent:
    student_id = student["student_id"]

    @tool
    def get_recent_checkins(days: int = 7) -> list:
        """Return this student's own daily check-ins (mood 1-10, sleep hours, stress 1-10,
        social contact 0-3, and when given energy, motivation
        and academic load 1-10) and emotion labels for the last N days, oldest first."""
        from datetime import date, timedelta

        days = max(1, min(int(days), 21))
        since = (date.fromisoformat(db.today_ist()) - timedelta(days=days - 1)).isoformat()
        rows = db.checkins_since(student_id, since)
        keep = ("date", "mood", "sleep_hours", "stress", "social_contact", "energy", "motivation", "academic_load")
        return [{**{k: r[k] for k in keep if k in r},
                 "emotions": (r.get("journal_features") or {}).get("emotions", [])} for r in rows]

    @tool
    def search_cbt_library(query: str) -> list:
        """Search Augur's vetted CBT library (techniques, psychoeducation, campus resources).
        Always call this before teaching any technique, and teach only what it returns."""
        results = library.search(query, k=3)
        if trace is not None and results:
            trace["technique"] = results[0]["source"]  # lets the app show the technique as a card
        return results

    @tool
    def log_exercise(technique: str, completed: bool, helpfulness: int = 0) -> str:
        """Record that the student practised a technique. helpfulness 1-5, or 0 if unknown."""
        detail = {"technique": technique[:60], "completed": bool(completed), "helpfulness": int(helpfulness)}
        db.audit("exercise", student_id, student_id, detail)
        db.update_student(student_id, last_exercise={**detail, "date": db.today_ist()})  # for follow-up next time
        return "logged"

    @tool
    def request_human(reason: str) -> str:
        """Use when the student asks to talk to a counsellor or a real person."""
        if on_request_human:
            on_request_human(reason)
        return ("A counsellor has been notified and will reach out. Tell the student this, and that "
                "Tele-MANAS 14416 is available any time if they need someone sooner.")

    return Agent(
        model=llm.strands_model(temperature=0.8),  # a little more natural variation than the default
        system_prompt=SYSTEM_PROMPT + "\n" + context,
        messages=to_strands_messages(history),
        tools=[get_recent_checkins, search_cbt_library, log_exercise, request_human],
        callback_handler=None,
    )
