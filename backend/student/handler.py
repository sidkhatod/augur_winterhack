"""Student self-service.

GET /me, PUT /me/consent, DELETE /me (erase all of the student's data),
POST /me/session-request (ask for a counsellor session), POST /me/exercise (log a tool the student used).
"""
from pydantic import BaseModel, Field

from shared import db
from shared.http import claims, groups, handle, parse, respond, user_id
from shared.models import ConsentUpdate


class SessionRequest(BaseModel):
    note: str = Field(default="", max_length=500)
    preferred: str = Field(default="", max_length=80)   # e.g. "weekday evenings"


class ExerciseLog(BaseModel):
    technique: str = Field(min_length=1, max_length=60)
    completed: bool = True
    helpfulness: int = Field(default=0, ge=0, le=5)


def _session_status(student: dict) -> dict | None:
    reqs = [f for f in db.list_flags(student["institution_id"])
            if f.get("student_id") == student["student_id"] and f.get("kind") == "request"]
    if not reqs:
        return None
    last = max(reqs, key=lambda f: f.get("created_at", ""))
    care = student.get("care") or {}
    return {"status": "scheduled" if care.get("next_session") else
            ("seen" if last.get("status") in ("acknowledged", "closed") else "waiting"),
            "requested_at": last.get("created_at"), "next_session": care.get("next_session")}


@handle
def lambda_handler(event, context):
    sid = user_id(event)
    student = db.ensure_student(sid, claims(event))
    route = event.get("routeKey", "")

    if route == "DELETE /me":
        counts = db.erase_student(sid, student["institution_id"])
        db.audit("student_erased", sid, sid, counts)  # counts only, no content
        return respond(200, {"erased": True, **counts})

    if route == "POST /me/session-request":
        body = parse(event, SessionRequest)
        flag = db.put_flag(student["institution_id"], {
            "student_id": sid, "student_name": student.get("name"), "kind": "request", "tier": "elevated",
            "explanations": ["Student asked for a counsellor session"
                             + (f" ({body.preferred})" if body.preferred else "")],
            "origin": "app", "request_note": body.note})
        db.audit("session_requested", sid, sid, {"flag_id": flag["flag_id"]})
        return respond(200, {"ok": True, "session": _session_status(db.get_student(sid) or student)})

    if route == "POST /me/exercise":
        body = parse(event, ExerciseLog)
        detail = body.model_dump()
        db.audit("exercise", sid, sid, detail)
        db.update_student(sid, last_exercise={**detail, "date": db.today_ist()})
        return respond(200, {"ok": True})

    if route == "PUT /me/consent":
        consent = parse(event, ConsentUpdate).model_dump()
        consent["companion"] = True  # required to use the app; escalation is a condition of use
        db.update_student(sid, consent=consent, consent_at=db.now_iso())
        db.audit("consent_updated", sid, sid, consent)
        student["consent"] = consent

    return respond(200, {
        "student_id": sid,
        "name": student.get("name"),
        "institution_id": student.get("institution_id"),
        "consent": student.get("consent"),
        "roles": sorted(groups(event)),
        "session": _session_status(student),
    })
