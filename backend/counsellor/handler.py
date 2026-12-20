"""Counsellor API (counsellors group only, scoped to the counsellor's institution).

GET  /flags                  queue: open alerts first, then trend flags by tier
GET  /analytics              campus trends (groups of 10+ students only) and the flag funnel
GET  /students/{studentId}   21-day series, flags, SOAP draft (respecting the student's consent)
POST /flags/ack              {"flag_id": ...}
POST /flags/outcome          {"flag_id": ..., "outcome": confirmed|not_a_concern|already_in_care}
GET  /clients                students in the counsellor's care: progress (score history), next session, follow-ups
POST /clients/note           {"student_id", "text", "kind": note|session, "next_session"?, "next_followup"?}
POST /clients/status         {"student_id", "status": active|closed}
"""
from __future__ import annotations

import json
from datetime import date, timedelta

from typing import Literal

from pydantic import BaseModel, Field

from insights.rules import rank
from shared import db
from shared.http import HttpError, handle, institution_of, parse, require_group, respond, user_id
from shared.models import OutcomeUpdate

ACTIVE = {"open", "acknowledged"}


class FlagRef(BaseModel):
    flag_id: str


class FlagOutcome(OutcomeUpdate):
    flag_id: str


class ClientNote(BaseModel):
    student_id: str
    text: str = Field(default="", max_length=2000)
    kind: Literal["note", "session"] = "note"
    next_session: str | None = Field(default=None, max_length=40)    # ISO date/time
    next_followup: str | None = Field(default=None, max_length=10)   # ISO date


class ClientStatus(BaseModel):
    student_id: str
    status: Literal["active", "closed"]


def _start_care(student_id: str, me: str, reason: str) -> None:
    s = db.get_student(student_id) or {}
    care = s.get("care") or {}
    if care.get("status") != "active":
        care = {**care, "status": "active", "since": db.today_ist(), "counsellor": me, "reason": reason,
                "notes": care.get("notes", [])}
        db.update_student(student_id, care=care)


def _client_summary(s: dict) -> dict:
    care = s.get("care") or {}
    hist = s.get("score_history") or []
    return {"student_id": s["student_id"], "name": s.get("name"), "since": care.get("since"),
            "status": care.get("status"), "reason": care.get("reason"),
            "next_session": care.get("next_session"), "next_followup": care.get("next_followup"),
            "last_note": (care.get("notes") or [{}])[-1].get("text") if care.get("notes") else None,
            "sessions": len([n for n in care.get("notes", []) if n.get("kind") == "session"]),
            "score_history": hist[-28:],
            "score_now": hist[-1]["score"] if hist else None,
            "score_at_start": next((h["score"] for h in hist if h["date"] >= (care.get("since") or "")), None)}


def _queue_rank(f: dict) -> tuple:
    is_open_alert = f.get("kind") == "alert" and f.get("status") == "open"
    return (0 if is_open_alert else 1, -rank(f.get("tier")), -((f.get("score") or {}).get("score") or 0))


def _summary(f: dict) -> dict:
    out = {k: f.get(k) for k in ("flag_id", "student_id", "student_name", "kind", "tier", "level", "status",
                                 "explanations", "origin", "created_at", "acknowledged_at", "outcome",
                                 "evaluated_on")}
    if f.get("score"):
        out["score"] = {k: f["score"].get(k) for k in ("score", "interval_80", "confidence")}
    return out


def _find_flag(inst: str, flag_id: str) -> dict:
    for f in db.list_flags(inst):
        if f["flag_id"] == flag_id:
            return f
    raise HttpError(404, "flag not found")


@handle
def lambda_handler(event, context):
    require_group(event, "counsellors")
    me = user_id(event)
    inst = institution_of(event)
    route = event.get("routeKey", "")

    if route == "GET /flags":
        flags = [f for f in db.list_flags(inst) if f.get("status") in ACTIVE]
        flags.sort(key=lambda f: f.get("created_at", ""), reverse=True)  # newest first...
        flags.sort(key=_queue_rank)  # ...within: open alerts, then by tier (stable sort)
        return respond(200, {"flags": [_summary(f) for f in flags]})

    if route == "GET /clients":
        clients = [_client_summary(s) for s in db.students_in_institution(inst)
                   if (s.get("care") or {}).get("status") == "active"]
        today = db.today_ist()
        due = [c for c in clients if (c.get("next_followup") or "9999") <= today]
        return respond(200, {"clients": sorted(clients, key=lambda c: c.get("next_followup") or "9999"),
                             "followups_due": len(due)})

    if route == "POST /clients/note":
        body = parse(event, ClientNote)
        s = db.get_student(body.student_id)
        if not s or s.get("institution_id") != inst:
            raise HttpError(404, "student not found")
        _start_care(body.student_id, me, "added by counsellor")
        s = db.get_student(body.student_id) or s
        care = s.get("care") or {}
        notes = care.get("notes", [])
        if body.text.strip():
            notes = (notes + [{"ts": db.now_iso(), "by": me, "text": body.text.strip(),
                               "kind": body.kind}])[-100:]
        care = {**care, "notes": notes}
        if body.next_session is not None:
            care["next_session"] = body.next_session or None
        if body.next_followup is not None:
            care["next_followup"] = body.next_followup or None
        db.update_student(body.student_id, care=care)
        db.audit("client_note", me, body.student_id, {"has_text": bool(body.text.strip())})
        return respond(200, {"ok": True, "client": _client_summary({**s, "care": care})})

    if route == "POST /clients/status":
        body = parse(event, ClientStatus)
        s = db.get_student(body.student_id)
        if not s or s.get("institution_id") != inst:
            raise HttpError(404, "student not found")
        if body.status == "active":
            _start_care(body.student_id, me, "added by counsellor")
        else:
            db.update_student(body.student_id, care={**(s.get("care") or {}), "status": "closed",
                                                     "closed_at": db.today_ist()})
        db.audit("client_status", me, body.student_id, {"status": body.status})
        return respond(200, {"ok": True})

    if route == "GET /analytics":
        from .analytics import campus_report

        return respond(200, campus_report(inst))

    if route == "GET /students/{studentId}":
        sid = event["pathParameters"]["studentId"]
        student = db.get_student(sid)
        if not student or student.get("institution_id") != inst:
            raise HttpError(404, "student not found")
        consent = student.get("consent") or {}
        flags = sorted([f for f in db.list_flags(inst) if f.get("student_id") == sid],
                       key=lambda f: f.get("created_at", ""), reverse=True)
        has_alert = any(f.get("kind") == "alert" for f in flags)
        if not consent.get("counsellor_flags", True) and not has_alert:
            raise HttpError(403, "the student has not consented to counsellor access")
        today = date.fromisoformat(db.today_ist())
        rows = sorted(db.checkins_since(sid, (today - timedelta(days=20)).isoformat()), key=lambda r: r["date"])
        series = []
        for r in rows:
            point = {k: r.get(k) for k in ("date", "mood", "sleep_hours", "stress", "social_contact",
                                        "energy", "motivation", "academic_load")}
            point["emotions"] = (r.get("journal_features") or {}).get("emotions", [])
            if consent.get("counsellor_excerpts") and r.get("journal"):
                point["journal"] = r["journal"]
            series.append(point)
        latest_trend = next((f for f in flags if f.get("kind") == "trend"), None)
        db.audit("student_viewed", me, sid, {})
        return respond(200, {
            "student": {"student_id": sid, "name": student.get("name"), "consent": consent},
            "series": series,
            "flags": [_summary(f) for f in flags],
            "rules": (latest_trend or {}).get("rules", []),
            "reports": (latest_trend or {}).get("reports"),
            "soap": (latest_trend or {}).get("soap"),
            "score": (latest_trend or {}).get("score"),
            "care": student.get("care"),
            "shared": next(({"summary": f.get("shared_summary"), "slot": f.get("requested_slot"),
                             "note": f.get("request_note"), "consent_level": f.get("consent_level")}
                            for f in flags if f.get("kind") == "request" and f.get("shared_summary") is not None), None),
            # identity only if the student chose to share it, or during a live crisis alert
            "contact": student.get("email") if (has_alert or any(f.get("identity_shared") for f in flags)) else None,
            "score_history": (student.get("score_history") or [])[-60:],
        })

    if route == "POST /flags/ack":
        ref = parse(event, FlagRef)
        f = _find_flag(inst, ref.flag_id)
        db.update_flag(inst, f["flag_id"], status="acknowledged", acknowledged_by=me,
                       acknowledged_at=db.now_iso())
        db.audit("flag_acknowledged", me, f["student_id"], {"flag_id": f["flag_id"]})
        return respond(200, {"ok": True})

    if route == "POST /flags/outcome":
        body = parse(event, FlagOutcome)
        f = _find_flag(inst, body.flag_id)
        db.update_flag(inst, f["flag_id"], status="closed", outcome=body.outcome,
                       outcome_note=body.note or "", outcome_by=me, closed_at=db.now_iso())
        # These labels are the training data the Phase 3 learned models need.
        db.audit("flag_outcome", me, f["student_id"], json.loads(body.model_dump_json()))
        if body.outcome == "confirmed" or f.get("kind") == "request":
            _start_care(f["student_id"], me, "referred by Augur" if f.get("kind") == "trend" else
                        ("crisis alert" if f.get("kind") == "alert" else "student asked"))
        return respond(200, {"ok": True})

    raise HttpError(404, "unknown route")
