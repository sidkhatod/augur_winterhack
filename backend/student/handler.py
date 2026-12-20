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


class AliasUpdate(BaseModel):
    alias: str = Field(min_length=3, max_length=30, pattern=r"^[A-Za-z][A-Za-z ]+$")


class ReminderUpdate(BaseModel):
    enabled: bool
    email: str | None = Field(default=None, max_length=120, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    time: str = Field(default="21:30", pattern=r"^([01]\d|2[0-3]):(00|30)$")


class ShareRequest(BaseModel):
    note: str = Field(default="", max_length=500)
    preferred: str = Field(default="", max_length=80)
    slot: str = Field(default="", max_length=40)
    include_trends: bool = True
    include_themes: bool = True
    alias_only: bool = True


class WinterUpdate(BaseModel):
    staying_back: bool


class InviteReply(BaseModel):
    action: str = Field(pattern=r"^(share|not_now)$")


class ExerciseLog(BaseModel):
    technique: str = Field(min_length=1, max_length=60)
    completed: bool = True
    helpfulness: int = Field(default=0, ge=0, le=5)


def _summary(student: dict) -> dict:
    """What a counsellor would receive if the student shares: plain words, no diagnosis, no messages.
    Computed from the student's own check-ins with the same engine the counsellor side uses."""
    from datetime import date, timedelta

    from insights import bayes

    today = date.fromisoformat(db.today_ist())
    rows = db.checkins_since(student["student_id"], (today - timedelta(days=27)).isoformat())
    if len(rows) < 3:
        return {"enough_data": False}
    a = bayes.analyse(rows, today, bayes.DEFAULT_PRIORS)
    sig = a["signals"]
    emotions, topics = {}, {}
    for r in rows:
        if (today - date.fromisoformat(r["date"])).days >= 14:
            continue
        for f in [r.get("journal_features") or {}] + list(r.get("chat_features") or []):
            for e in f.get("emotions", []):
                emotions[e] = emotions.get(e, 0) + 1
            for t in f.get("topics", []):
                topics[t] = topics.get(t, 0) + 1
    top_e = [e for e, _ in sorted(emotions.items(), key=lambda kv: -kv[1])[:3]]
    top_t = [t.replace("_", " ") for t, _ in sorted(topics.items(), key=lambda kv: -kv[1])[:2]]
    shared = (f"Feeling {', '.join(top_e)}" if top_e else "Nothing specific yet") + (f"; mostly about {' and '.join(top_t)}." if top_t else ".")
    measured = []
    for k, label, unit in (("sleep_hours", "Sleep", "h"), ("mood", "Mood", "/10"), ("social_contact", "Time with people", "/3")):
        p = sig.get(k) or {}
        if p.get("recent_mean") is not None and p.get("baseline_mean") is not None:
            measured.append(f"{label} {p['baseline_mean']:.1f}{unit} before, {p['recent_mean']:.1f}{unit} this week")
    worse = [bayes.LABELS[k].lower() for k, p in sig.items() if (p.get("p_worse") or 0) >= 0.8]
    pattern = ("Lower than usual: " + ", ".join(worse) + ".") if worse else "No clear change from your usual."
    step = ("A short chat with a counsellor about sleep and how the week has felt." if "sleep" in worse else
            "A short chat with a counsellor about what's been weighing on you.")
    return {"enough_data": True, "shared": shared, "measured": "; ".join(measured) + ".", "pattern": pattern,
            "next_step": step, "days": len(rows)}


def _my_plan(student: dict) -> list[dict] | None:
    care = student.get("care") or {}
    if care.get("status") != "active" or not care.get("plan"):
        return None
    from counsellor.handler import _plan_progress

    return _plan_progress(student, care["plan"])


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

    if route == "GET /me/summary":
        return respond(200, _summary(student))

    if route == "PUT /me/alias":
        body = parse(event, AliasUpdate)
        db.update_student(sid, name=body.alias.strip(), alias=True)
        return respond(200, {"ok": True, "name": body.alias.strip()})

    if route == "PUT /me/reminder":
        body = parse(event, ReminderUpdate)
        email = body.email or student.get("reminder_email") or claims(event).get("email") or student.get("email", "")
        db.update_student(sid, reminder={"enabled": body.enabled, "time": body.time}, reminder_email=email)
        return respond(200, {"ok": True, "reminder": {"enabled": body.enabled, "time": body.time}, "email": email})

    if route == "POST /me/reminder/test":
        from reminders.handler import send

        email = student.get("reminder_email") or claims(event).get("email") or student.get("email", "")
        return respond(200, {"sent": send(email, student.get("name") or "there"), "email": email})

    if route == "POST /me/session-request":
        body = parse(event, ShareRequest)
        summary = _summary(student) if (body.include_trends or body.include_themes) else {}
        shared = {k: v for k, v in summary.items() if (k == "shared" and body.include_themes) or
                  (k in ("measured", "pattern", "next_step") and body.include_trends)}
        flag = db.put_flag(student["institution_id"], {
            "student_id": sid, "student_name": student.get("name"), "kind": "request", "tier": "elevated",
            "explanations": ["Student asked for a counsellor session"
                             + (f" ({body.slot or body.preferred})" if (body.slot or body.preferred) else "")],
            "origin": "app", "request_note": body.note, "requested_slot": body.slot,
            "shared_summary": shared, "consent_level": "L2 summary shared" if shared else "L1 request only",
            "identity_shared": not body.alias_only})
        db.audit("session_requested", sid, sid, {"flag_id": flag["flag_id"]})
        return respond(200, {"ok": True, "session": _session_status(db.get_student(sid) or student)})

    if route == "POST /me/exercise":
        body = parse(event, ExerciseLog)
        detail = body.model_dump()
        db.audit("exercise", sid, sid, detail)
        log = ((student.get("exercise_log") or []) + [{"technique": detail["technique"], "date": db.today_ist()}])[-60:]
        db.update_student(sid, last_exercise={**detail, "date": db.today_ist()}, exercise_log=log)
        return respond(200, {"ok": True})

    if route == "PUT /me/winter":
        body = parse(event, WinterUpdate)
        db.update_student(sid, winter={"staying_back": body.staying_back, "updated": db.today_ist()})
        db.audit("winter_update", sid, sid, {"staying_back": body.staying_back})
        return respond(200, {"ok": True})

    if route == "POST /me/invite":
        body = parse(event, InviteReply)
        inv = student.get("invite") or {}
        if inv:
            db.update_student(sid, invite={**inv, "status": "not_now" if body.action == "not_now" else "accepted",
                                           "replied_at": db.now_iso()})
            db.audit("invite_reply", sid, sid, {"action": body.action})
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
        "reminder": student.get("reminder"),
        "invite": student.get("invite") if (student.get("invite") or {}).get("status") == "sent" else None,
        "plan": _my_plan(student),
        "winter": student.get("winter"),
        "email": student.get("reminder_email") or claims(event).get("email") or student.get("email", ""),
    })
