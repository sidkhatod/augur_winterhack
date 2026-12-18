"""Campus-level analytics for counsellors and institution admins.

Privacy rule: a weekly group is shown only if at least K_MIN distinct students checked in that week,
so no individual can be picked out. Flag numbers are counts only, with no names.
"""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from statistics import mean, median

from shared import db

K_MIN = 10
SIGNALS = ("mood", "sleep_hours", "stress", "energy")


def _week_start(d: str) -> str:
    day = date.fromisoformat(d)
    return (day - timedelta(days=day.weekday())).isoformat()


def campus_report(institution_id: str, weeks: int = 6) -> dict:
    today = date.fromisoformat(db.today_ist())
    since = (today - timedelta(days=7 * weeks)).isoformat()

    by_week: dict[str, dict] = defaultdict(lambda: {"students": set(), "values": defaultdict(list),
                                                    "topics": Counter(), "checkins": 0})
    students = db.students_in_institution(institution_id)
    for s in students:
        for r in db.checkins_since(s["student_id"], since):
            w = by_week[_week_start(r["date"])]
            w["students"].add(s["student_id"])
            w["checkins"] += 1
            for k in SIGNALS:
                if r.get(k) is not None:
                    w["values"][k].append(float(r[k]))
            w["topics"].update((r.get("journal_features") or {}).get("topics", []))

    weekly = []
    for wk in sorted(by_week):
        w = by_week[wk]
        n = len(w["students"])
        if n < K_MIN:
            weekly.append({"week": wk, "students": None, "suppressed": True})
            continue
        row = {"week": wk, "students": n, "checkins": w["checkins"], "suppressed": False,
               "top_topics": [t for t, c in w["topics"].most_common(3) if c >= 3]}
        for k in SIGNALS:
            vals = w["values"][k]
            row[k] = round(mean(vals), 2) if len(vals) >= K_MIN else None
        weekly.append(row)

    flags = [f for f in db.list_flags(institution_id) if f.get("created_at", "") >= since]
    acked = [f for f in flags if f.get("acknowledged_at") or f.get("status") in ("acknowledged", "closed")]
    closed = [f for f in flags if f.get("status") == "closed"]
    ack_minutes = []
    for f in flags:
        if f.get("kind") == "alert" and f.get("acknowledged_at"):
            t0 = datetime.fromisoformat(f["created_at"])
            t1 = datetime.fromisoformat(f["acknowledged_at"])
            ack_minutes.append((t1 - t0).total_seconds() / 60)

    return {
        "k_min": K_MIN,
        "enrolled": len(students),
        "weekly": weekly,
        "funnel": {
            "raised": len(flags),
            "alerts": sum(f.get("kind") == "alert" for f in flags),
            "acknowledged": len(acked),
            "closed": len(closed),
            "outcomes": dict(Counter(f.get("outcome") for f in closed if f.get("outcome"))),
            "median_minutes_to_ack_alerts": round(median(ack_minutes), 1) if ack_minutes else None,
        },
        "by_tier": dict(Counter(f.get("tier") for f in flags)),
    }
