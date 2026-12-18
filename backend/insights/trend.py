"""Turns a student's recent feature rows into per-signal reports the rules can read."""
from __future__ import annotations

from collections import Counter
from datetime import date
from statistics import mean

from .stats import mann_kendall, mann_whitney_less

SIGNALS = ["mood", "sleep_hours", "social_contact", "stress", "energy", "motivation", "academic_load"]


def _series(rows: list[dict], key: str) -> list[tuple[str, float]]:
    return [(r["date"], float(r[key])) for r in rows if r.get(key) is not None]


def signal_report(series: list[tuple[str, float]], today: date) -> dict:
    values = [v for _, v in series]
    recent = [v for d, v in series if (today - date.fromisoformat(d)).days < 7]
    baseline = [v for d, v in series if (today - date.fromisoformat(d)).days >= 7]
    out: dict = {
        "n": len(values),
        "recent_mean": round(mean(recent), 2) if recent else None,
        "baseline_mean": round(mean(baseline), 2) if baseline else None,
        "trend": "insufficient data",
    }
    if len(values) >= 5:
        mk = mann_kendall(values[-14:])
        out.update(trend=mk["trend"], mk_p=mk["p"], slope=mk["slope"])
    out["mw_lower_p"] = mann_whitney_less(recent, baseline)
    out["mw_higher_p"] = mann_whitney_less([-v for v in recent], [-v for v in baseline])
    return out


def build_reports(rows: list[dict], today: date) -> dict:
    rows = sorted(rows, key=lambda r: r["date"])
    reports = {s: signal_report(_series(rows, s), today) for s in SIGNALS}
    last = rows[-1]["date"] if rows else None
    reports["engagement"] = {
        "checkins_21d": len(rows),
        "days_since_checkin": (today - date.fromisoformat(last)).days if last else None,
    }
    emotion_days: Counter = Counter()
    topic_counts: Counter = Counter()
    distortion_counts: Counter = Counter()
    for r in rows:
        if (today - date.fromisoformat(r["date"])).days >= 7:
            continue
        feats = [r.get("journal_features") or {}] + list(r.get("chat_features") or [])
        day_emotions = set()
        for f in feats:
            day_emotions.update(f.get("emotions", []))
            topic_counts.update(f.get("topics", []))
            distortion_counts.update(f.get("distortions", []))
        emotion_days.update(day_emotions)
    reports["text"] = {
        "emotion_days_7d": dict(emotion_days),
        "top_topics": [t for t, _ in topic_counts.most_common(3)],
        "top_distortions": [d for d, _ in distortion_counts.most_common(3)],
    }
    return reports
