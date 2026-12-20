"""POST /checkins (save today's check-in) and GET /checkins?days=N (the student's own history)."""
from __future__ import annotations

from datetime import date, timedelta

from features.extract import safe_extract
from safety import escalation
from safety.gate import input_gate
from shared import db
from shared.http import HttpError, claims, handle, parse, respond, user_id
from shared.models import CheckIn

# Check-in chips -> the closed emotion vocabulary used by insights. No model call needed.
TAG_EMOTION = {
    "happy": "joy", "excited": "joy", "grateful": "gratitude", "relaxed": "calm", "content": "calm",
    "anxious": "anxiety", "stressed": "overwhelm", "sad": "sadness", "lonely": "loneliness", "angry": "anger",
    "desperate": "hopelessness", "hopeless": "hopelessness", "bored": "numbness", "unsure": "anxiety",
    "alone all day": "loneliness", "guilty": "guilt", "missing home": "loneliness", "stayed in all day": "numbness",
}
TAG_TOPIC = {"exam prep": "exams", "deadline": "academics", "skipped classes": "academics", "attended classes": "academics",
             "family call": "family", "friends": "friends", "party": "friends", "club activity": "friends",
             "missing home": "family", "festive plans": "friends"}


def tag_features(tags: list[str], mood: int) -> dict | None:
    t = [x.lower() for x in tags]
    emotions = list(dict.fromkeys(TAG_EMOTION[x] for x in t if x in TAG_EMOTION))[:3]
    topics = list(dict.fromkeys(TAG_TOPIC[x] for x in t if x in TAG_TOPIC))[:3]
    if not emotions and not topics:
        return None
    return {"emotions": emotions, "intensity": max(1, min(5, (11 - mood) // 2)), "distortions": [],
            "topics": topics, "risk_language": False, "source": "chips"}


@handle
def lambda_handler(event, context):
    sid = user_id(event)
    student = db.ensure_student(sid, claims(event))

    if event.get("routeKey") == "GET /checkins":
        days = int((event.get("queryStringParameters") or {}).get("days", "21"))
        days = max(1, min(days, 60))
        since = (date.fromisoformat(db.today_ist()) - timedelta(days=days - 1)).isoformat()
        rows = sorted(db.checkins_since(sid, since), key=lambda r: r["date"])
        return respond(200, {"checkins": rows})

    if not student.get("consent"):
        raise HttpError(409, "consent required before the first check-in")

    body: CheckIn = parse(event, CheckIn)
    row = body.model_dump(exclude_none=True)
    crisis = None

    if body.journal:
        verdict = input_gate(body.journal)
        row["journal_risk_level"] = verdict.risk_level
        if verdict.risk_level >= 2:
            escalation.escalate(student, verdict, origin="checkin")
            crisis = {
                "message": escalation.crisis_message(verdict.risk_level, student.get("name")),
                "resources": escalation.crisis_resources(),
                "risk_level": verdict.risk_level,
            }
        feats = safe_extract(body.journal)
        if feats:
            row["journal_features"] = feats
        if not (student.get("consent") or {}).get("counsellor_excerpts"):
            row.pop("journal", None)  # keep only derived features unless the student agreed to share text
            row["journal_stored"] = False

    if body.tags and "journal_features" not in row:
        tf = tag_features(body.tags, body.mood)
        if tf:
            row["journal_features"] = tf
    saved = db.put_checkin(sid, db.today_ist(), row)
    db.audit("checkin", sid, sid, {"date": saved["date"], "has_journal": bool(body.journal)})
    return respond(201, {"checkin": saved, "crisis": crisis})
