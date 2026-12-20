"""Layer 4 job: nightly (EventBridge) or on demand (POST /admin/run-insights, counsellors only).

For each consenting student, 28 days of feature rows feed two engines:
  - bayes.analyse: the probabilistic score (0-100, 80% interval, confidence, plain-language drivers),
    with priors estimated from this institution's cohort and weights refit from counsellor outcomes;
  - rules.yaml: readable rules kept as a safety net for patterns the score can't see well
    (e.g. an already-flagged student going silent, when there is too little data to score).
The higher tier wins. Then: create/update/auto-resolve the flag and draft a SOAP note.
"""
from __future__ import annotations

import logging
from datetime import date, timedelta

from shared import db
from shared import config
from shared.http import HttpError, groups, handle, institution_of, respond

from . import bayes
from . import feedback
from . import rules as rule_engine
from .soap import draft
from .trend import build_reports

log = logging.getLogger("augur")


def _first_day(student: dict, rows: list[dict]) -> date:
    created = (student.get("created_at") or "")[:10]
    first_row = min((r["date"] for r in rows), default=None)
    candidates = [d for d in (created, first_row) if d]
    return date.fromisoformat(min(candidates)) if candidates else date.fromisoformat(db.today_ist())


def run_for_student(student: dict, today: date, rules: list[dict], rows: list[dict] | None = None,
                    priors: dict | None = None, weights: dict | None = None, model_info: dict | None = None) -> dict | None:
    if (student.get("consent") or {}).get("trend_analysis") is False:
        return None
    sid, inst = student["student_id"], student["institution_id"]
    if rows is None:
        rows = db.checkins_since(sid, (today - timedelta(days=bayes.WINDOW_DAYS - 1)).isoformat())
    if not rows:
        return None
    analysis = bayes.analyse(rows, today, priors or bayes.DEFAULT_PRIORS, weights,
                             first_day=_first_day(student, rows))
    hist = [h for h in (student.get("score_history") or []) if h.get("date") != today.isoformat()]
    hist.append({"date": today.isoformat(), "score": analysis["score"], "tier": analysis["tier"]})
    db.update_student(sid, score_history=hist[-90:])  # progress over time for the counsellor
    rule_rows = [r for r in rows if (today - date.fromisoformat(r["date"])).days < 21]
    reports = build_reports(rule_rows, today)
    existing = db.open_trend_flags(inst, sid)
    previous_tier = max((f.get("tier") for f in existing), key=rule_engine.rank, default=None)
    evaluation = rule_engine.evaluate(reports, previous_tier, rules)
    tier = max(analysis["tier"], evaluation["tier"], key=rule_engine.rank)
    evaluation = {**evaluation, "tier": tier}

    if tier == "none":
        for f in existing:  # the pattern has cleared; close it so the queue stays honest
            db.update_flag(inst, f["flag_id"], status="resolved_auto", resolved_at=db.now_iso())
        return {"student_id": sid, "tier": "none"}

    score = {k: analysis[k] for k in ("model", "score", "interval_80", "confidence", "tier", "features",
                                      "contributions", "drivers", "engagement", "risk_language_days_14")}
    score["signals"] = {s: {k: v for k, v in p.items() if k in ("recent_mean", "baseline_mean", "effect", "p_worse",
                                                                 "since", "p_worse_change", "n_recent", "n_baseline")}
                        for s, p in analysis["signals"].items() if p.get("p_worse") is not None}
    score["model_info"] = model_info or {"weights": "prior"}
    soap = draft(student.get("name") or "the student", reports, evaluation, score)
    explanations = list(analysis["drivers"]) if analysis["tier"] != "none" else []
    explanations += [f["explain"] for f in evaluation["fired"]]
    payload = {
        "tier": tier,
        "explanations": explanations or ["Flagged by the rules safety net"],
        "rules": evaluation["fired"],
        "reports": reports,
        "score": score,
        "soap": soap,
        "evaluated_on": today.isoformat(),
    }
    if existing:  # update the open flag rather than stacking duplicates
        db.update_flag(inst, existing[-1]["flag_id"], **payload)
        flag_id = existing[-1]["flag_id"]
    else:
        flag_id = db.put_flag(inst, {"student_id": sid, "student_name": student.get("name"),
                                     "kind": "trend", "origin": "insights", **payload})["flag_id"]
    db.audit("trend_flag", "insights", sid, {"tier": tier, "flag_id": flag_id, "score": analysis["score"],
                                              "rules": [f["id"] for f in evaluation["fired"]]})
    return {"student_id": sid, "tier": tier, "score": analysis["score"],
            "rules": [f["id"] for f in evaluation["fired"]]}


def run(institution_id: str | None = None) -> list[dict]:
    today = date.fromisoformat(db.today_ist())
    rules = rule_engine.load_rules()
    results = []
    insts = [institution_id] if institution_id else [config.DEFAULT_INSTITUTION]

    # SOAP drafts are network-bound model calls; run students in parallel so the on-demand
    # route stays well inside API Gateway's 30-second limit.
    from concurrent.futures import ThreadPoolExecutor

    since = (today - timedelta(days=bayes.WINDOW_DAYS - 1)).isoformat()
    for inst in insts:
        students = db.students_in_institution(inst)
        with ThreadPoolExecutor(max_workers=8) as pool:
            all_rows = dict(zip([s["student_id"] for s in students],
                                pool.map(lambda s: db.checkins_since(s["student_id"], since), students)))
        priors = bayes.cohort_priors(all_rows)                    # this campus's own baselines
        weights, model_info = feedback.weights_for(db.list_flags(inst))  # refit from counsellor outcomes

        def safe(student, all_rows=all_rows, priors=priors, weights=weights, model_info=model_info):
            try:
                return run_for_student(student, today, rules, all_rows.get(student["student_id"], []),
                                       priors, weights, model_info)
            except Exception:  # noqa: BLE001 - one bad row must not stop the run
                log.exception("insights failed for a student")
                return None

        with ThreadPoolExecutor(max_workers=8) as pool:
            results += [r for r in pool.map(safe, students) if r]
    return results


@handle
def _http(event, context):
    if "counsellors" not in groups(event):
        raise HttpError(403, "requires the counsellors group")
    results = run(institution_of(event))
    return respond(200, {"evaluated": len(results), "flagged": [r for r in results if r["tier"] != "none"],
                         "model": feedback.weights_for(db.list_flags(institution_of(event)))[1]})


def lambda_handler(event, context):
    if event.get("routeKey"):
        return _http(event, context)
    results = run()
    log.info("insights run: %d students, %d flagged", len(results), sum(r["tier"] != "none" for r in results))
    return {"evaluated": len(results)}
