"""Layer 4 job: nightly (EventBridge) or on demand (POST /admin/run-insights, counsellors only).

For each consenting student: 21 days of feature rows -> signal reports -> rules -> flag + SOAP draft.
"""
from __future__ import annotations

import logging
from datetime import date, timedelta

from shared import db
from shared import config
from shared.http import HttpError, groups, handle, institution_of, respond

from . import rules as rule_engine
from .soap import draft
from .trend import build_reports

log = logging.getLogger("augur")


def run_for_student(student: dict, today: date, rules: list[dict]) -> dict | None:
    if (student.get("consent") or {}).get("trend_analysis") is False:
        return None
    sid, inst = student["student_id"], student["institution_id"]
    rows = db.checkins_since(sid, (today - timedelta(days=20)).isoformat())
    if not rows:
        return None
    reports = build_reports(rows, today)
    existing = db.open_trend_flags(inst, sid)
    previous_tier = max((f.get("tier") for f in existing), key=rule_engine.rank, default=None)
    evaluation = rule_engine.evaluate(reports, previous_tier, rules)

    if evaluation["tier"] == "none":
        for f in existing:  # the pattern has cleared; close it so the queue stays honest
            db.update_flag(inst, f["flag_id"], status="resolved_auto", resolved_at=db.now_iso())
        return {"student_id": sid, "tier": "none"}

    soap = draft(student.get("name") or "the student", reports, evaluation)
    payload = {
        "tier": evaluation["tier"],
        "explanations": [f["explain"] for f in evaluation["fired"]],
        "rules": evaluation["fired"],
        "reports": reports,
        "soap": soap,
        "evaluated_on": today.isoformat(),
    }
    if existing:  # update the open flag rather than stacking duplicates
        db.update_flag(inst, existing[-1]["flag_id"], **payload)
        flag_id = existing[-1]["flag_id"]
    else:
        flag_id = db.put_flag(inst, {"student_id": sid, "student_name": student.get("name"),
                                     "kind": "trend", "origin": "insights", **payload})["flag_id"]
    db.audit("trend_flag", "insights", sid, {"tier": evaluation["tier"], "flag_id": flag_id,
                                              "rules": [f["id"] for f in evaluation["fired"]]})
    return {"student_id": sid, "tier": evaluation["tier"], "rules": [f["id"] for f in evaluation["fired"]]}


def run(institution_id: str | None = None) -> list[dict]:
    today = date.fromisoformat(db.today_ist())
    rules = rule_engine.load_rules()
    results = []
    insts = [institution_id] if institution_id else [config.DEFAULT_INSTITUTION]

    def safe(student):
        try:
            return run_for_student(student, today, rules)
        except Exception:  # noqa: BLE001 - one bad row must not stop the run
            log.exception("insights failed for a student")
            return None

    # SOAP drafts are network-bound model calls; run students in parallel so the on-demand
    # route stays well inside API Gateway's 30-second limit.
    from concurrent.futures import ThreadPoolExecutor

    for inst in insts:
        with ThreadPoolExecutor(max_workers=8) as pool:
            results += [r for r in pool.map(safe, db.students_in_institution(inst)) if r]
    return results


@handle
def _http(event, context):
    if "counsellors" not in groups(event):
        raise HttpError(403, "requires the counsellors group")
    results = run(institution_of(event))
    return respond(200, {"evaluated": len(results), "flagged": [r for r in results if r["tier"] != "none"]})


def lambda_handler(event, context):
    if event.get("routeKey"):
        return _http(event, context)
    results = run()
    log.info("insights run: %d students, %d flagged", len(results), sum(r["tier"] != "none" for r in results))
    return {"evaluated": len(results)}
