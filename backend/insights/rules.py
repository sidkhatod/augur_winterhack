"""Deterministic rule engine over the signal reports. Every fired rule carries its own explanation."""
from __future__ import annotations

import os

import yaml

TIERS = ["none", "watch", "elevated", "high", "imminent"]
_RULES_PATH = os.path.join(os.path.dirname(__file__), "rules.yaml")


def load_rules(path: str = _RULES_PATH) -> list[dict]:
    with open(path, encoding="utf-8") as f:
        return yaml.safe_load(f)["rules"]


def rank(tier: str | None) -> int:
    return TIERS.index(tier) if tier in TIERS else 0


def _signal_ok(report: dict, cond: dict) -> bool:
    for key, want in cond.items():
        if key == "trend" and report.get("trend") != want:
            return False
        if key == "min_points" and report.get("n", 0) < want:
            return False
        if key == "recent_mean_below" and not (report.get("recent_mean") is not None and report["recent_mean"] < want):
            return False
        if key == "recent_mean_above" and not (report.get("recent_mean") is not None and report["recent_mean"] > want):
            return False
        if key == "mw_lower_p_below" and not (report.get("mw_lower_p") is not None and report["mw_lower_p"] < want):
            return False
        if key == "mw_higher_p_below" and not (report.get("mw_higher_p") is not None and report["mw_higher_p"] < want):
            return False
    return True


def _rule_fires(rule: dict, reports: dict, previous_tier: str | None) -> bool:
    for key, cond in rule["when"].items():
        if key == "engagement":
            days = reports["engagement"].get("days_since_checkin")
            if days is None or days <= cond.get("days_since_checkin_over", 10**6):
                return False
        elif key == "emotion_days_at_least":
            counts = reports.get("text", {}).get("emotion_days_7d", {})
            if any(counts.get(e, 0) < n for e, n in cond.items()):
                return False
        elif key == "previous_tier_at_least":
            if rank(previous_tier) < rank(cond):
                return False
        elif key in reports:
            if not _signal_ok(reports[key], cond):
                return False
        else:
            return False
    return True


def evaluate(reports: dict, previous_tier: str | None = None, rules: list[dict] | None = None) -> dict:
    fired = [r for r in (rules or load_rules()) if _rule_fires(r, reports, previous_tier)]
    if not fired:
        return {"tier": "none", "fired": []}
    top = max(fired, key=lambda r: rank(r["tier"]))
    return {"tier": top["tier"], "fired": [{"id": r["id"], "tier": r["tier"], "explain": r["explain"]} for r in fired]}
