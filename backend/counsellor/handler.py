"""Counsellor API (counsellors group only, scoped to the counsellor's institution).

GET  /flags                  queue: open alerts first, then trend flags by tier
GET  /analytics              campus trends (groups of 10+ students only) and the flag funnel
GET  /students/{studentId}   21-day series, flags, SOAP draft (respecting the student's consent)
POST /flags/ack              {"flag_id": ...}
POST /flags/outcome          {"flag_id": ..., "outcome": confirmed|not_a_concern|already_in_care}
"""
from __future__ import annotations

import json
from datetime import date, timedelta

from pydantic import BaseModel

from insights.rules import rank
from shared import db
from shared.http import HttpError, handle, institution_of, parse, require_group, respond, user_id
from shared.models import OutcomeUpdate

ACTIVE = {"open", "acknowledged"}


class FlagRef(BaseModel):
    flag_id: str


class FlagOutcome(OutcomeUpdate):
    flag_id: str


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
        return respond(200, {"ok": True})

    raise HttpError(404, "unknown route")
