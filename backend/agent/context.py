"""Per-turn context injected into the companion's prompt, and the rolling conversation summary."""
from __future__ import annotations

from datetime import date, timedelta
from statistics import mean

from shared import db, llm


def trend_summary(student_id: str) -> str:
    today = date.fromisoformat(db.today_ist())
    rows = db.checkins_since(student_id, (today - timedelta(days=13)).isoformat())
    if len(rows) < 3:
        return "Not enough check-ins yet for a trend."
    recent_cut = (today - timedelta(days=6)).isoformat()
    recent = [r for r in rows if r["date"] >= recent_cut]
    earlier = [r for r in rows if r["date"] < recent_cut]
    parts = []
    for key, label, unit in (("mood", "mood", "/10"), ("sleep_hours", "sleep", "h"),
                             ("social_contact", "social contact", "/3"),
                             ("energy", "energy", "/10"), ("motivation", "motivation", "/10")):
        r = [x[key] for x in recent if key in x]
        e = [x[key] for x in earlier if key in x]
        if not r:
            continue
        s = f"{label} avg {mean(r):.1f}{unit} this week"
        if e:
            diff = mean(r) - mean(e)
            if abs(diff) >= 0.5:
                s += f" ({'up' if diff > 0 else 'down'} from {mean(e):.1f})"
        parts.append(s)
    return "; ".join(parts) or "No check-in values yet."


def today_emotions(student_id: str) -> str:
    row = db.get_checkin(student_id, db.today_ist()) or {}
    emotions: list[str] = list((row.get("journal_features") or {}).get("emotions", []))
    for f in row.get("chat_features", [])[-3:]:
        emotions += f.get("emotions", [])
    seen = list(dict.fromkeys(emotions))
    return ", ".join(seen[:5]) or "unknown"


def build_context(student: dict, verdict, emotions: str, trend: str) -> str:
    return "\n".join([
        f"- Student's first name: {student.get('name') or 'unknown'}",
        f"- Intent of this message: {verdict.intent}",
        f"- Current risk level (0-3): {verdict.risk_level}"
        + (" -> slow down, validate, and offer the counselling booking and Tele-MANAS 14416." if verdict.risk_level == 1 else ""),
        f"- Emotions today: {emotions}",
        f"- Check-in trend: {trend}",
        f"- Conversation summary so far: {student.get('summary') or '(new conversation)'}",
    ])


SUMMARY_PROMPT = """Summarise this conversation between a student and a wellbeing companion in at most
5 short lines, for the companion's own memory: what the student is dealing with, what helped,
techniques tried, anything to follow up. No diagnosis. No quotes."""


def refresh_summary(student: dict, messages: list[dict]) -> None:
    transcript = "\n".join(f"{m['role']}: {m['text']}" for m in messages[-20:])
    previous = student.get("summary") or ""
    text = llm.chat_text(SUMMARY_PROMPT, [{"role": "user", "content": f"Previous summary:\n{previous}\n\nNew messages:\n{transcript}"}])
    db.update_student(student["student_id"], summary=text[:800])
