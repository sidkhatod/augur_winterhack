"""Calibrate and evaluate the Layer 4 score on simulated students.

Why simulation: there are no real labelled outcomes yet. So instead of guessing cut-offs, we set them
to target false-alarm rates on simulated stable students, then measure how fast and how often the
score catches simulated declines of known size. Real labels (feedback.py) replace this later.

Simulated student: 28 days. A latent day-to-day wellbeing factor (AR(1), phi=0.5) drives mood,
energy, motivation, sleep and social contact together (real signals are correlated, and treating them
as independent would overstate the evidence). Each signal adds its own noise, is rounded and clipped
like the real check-in. 15% of days are missed at random; text appears on ~30% of days.
Decline: from `onset` days ago, the latent factor drops by `effect` SDs, negative text rises and
check-ins become patchier (35% missed).

    python scripts/calibrate_insights.py            # ~1 minute
"""
from __future__ import annotations

import os
import random
import sys
from datetime import date, timedelta

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))
from insights.bayes import analyse, DEFAULT_PRIORS  # noqa: E402
from insights.rules import evaluate, load_rules  # noqa: E402
from insights.trend import build_reports  # noqa: E402

RULES = load_rules()


def old_engine_flags(rows) -> bool:
    """v1 for comparison: fixed rules over Mann-Kendall / Mann-Whitney (21 days)."""
    recent = [r for r in rows if (TODAY - date.fromisoformat(r["date"])).days < 21]
    return evaluate(build_reports(recent, TODAY), None, RULES)["tier"] != "none"

TODAY = date(2026, 12, 20)
TARGET_FALSE_ALARM = {"watch": 0.10, "elevated": 0.04, "high": 0.01}


def clip(x, lo, hi):
    return max(lo, min(hi, x))


def simulate(rng: random.Random, effect: float = 0.0, onset: int = 0) -> list[dict]:
    base = {"mood": rng.uniform(5.5, 8), "sleep_hours": rng.uniform(6, 8), "social_contact": rng.uniform(1.5, 2.6),
            "stress": rng.uniform(4, 6.5), "academic_load": rng.uniform(5, 7)}
    f, rows = 0.0, []
    for d in range(27, -1, -1):
        f = 0.5 * f + rng.gauss(0, 0.87)          # AR(1) with unit marginal variance
        declining = effect > 0 and d < onset
        latent = f - (effect if declining else 0.0)
        if rng.random() < (0.35 if declining else 0.15):
            continue
        mood = clip(round(base["mood"] + 0.9 * latent + rng.gauss(0, 0.6)), 1, 10)
        row = {"date": (TODAY - timedelta(days=d)).isoformat(), "mood": mood,
               "sleep_hours": round(clip(base["sleep_hours"] + 0.45 * latent + rng.gauss(0, 0.6), 3, 10), 1),
               "social_contact": clip(round(base["social_contact"] + 0.35 * latent + rng.gauss(0, 0.5)), 0, 3),
               "stress": clip(round(base["stress"] - 0.7 * latent + rng.gauss(0, 1.0)), 1, 10),
               "energy": clip(round(0.8 * mood + rng.gauss(1.0, 0.8)), 1, 10),
               "motivation": clip(round(0.8 * mood + rng.gauss(0.8, 0.9)), 1, 10),
               "academic_load": clip(round(base["academic_load"] + rng.gauss(0, 1.2)), 1, 10)}
        if rng.random() < 0.3:
            neg = rng.random() < (0.7 if declining else 0.3)
            row["journal_features"] = {
                "emotions": (["hopelessness", "sadness"] if declining and rng.random() < 0.4 else
                             ["sadness"] if neg else ["calm"]),
                "intensity": rng.randint(3, 5) if declining else rng.randint(1, 3),
                "distortions": ["all_or_nothing"] if declining and rng.random() < 0.5 else [],
                "topics": ["academics"], "risk_language": False}
        rows.append(row)
    return rows


def score(rows, seed):
    return analyse(rows, TODAY, DEFAULT_PRIORS, seed=seed)["score"]


def main(n_null: int = 400, n_each: int = 150):
    rng = random.Random(2026)
    null_rows = [simulate(rng) for _ in range(n_null)]
    null = sorted(score(r, i) for i, r in enumerate(null_rows))
    old_fa = sum(old_engine_flags(r) for r in null_rows) / n_null

    def quantile(q):
        return null[min(len(null) - 1, int(q * len(null)))]

    cut = {t: round(quantile(1 - fa), 1) for t, fa in TARGET_FALSE_ALARM.items()}
    print("Null (stable) students:", n_null)
    print("  median score %.1f, 90th %.1f, 96th %.1f, 99th %.1f" % (quantile(0.5), quantile(0.9), quantile(0.96), quantile(0.99)))
    print("  cut-offs for target false-alarm rates:", cut)
    print("  old rule engine (v1) false-alarm rate: %.1f%%" % (100 * old_fa))
    matched = quantile(1 - max(old_fa, 1.0 / n_null))   # v2 cut-off with the SAME false-alarm rate as v1

    print("\nDetection rate (share of declining students at or above each tier)")
    print("  effect  onset(days)   watch  elevated  high   | v2 at v1's FA rate | v1 rules (any flag)")
    for effect in (0.5, 1.0, 1.5):
        for onset in (3, 7, 14):
            sims = [simulate(rng, effect, onset) for _ in range(n_each)]
            s = [score(r, i) for i, r in enumerate(sims)]
            rates = [sum(v >= cut[t] for v in s) / len(s) for t in ("watch", "elevated", "high")]
            old = sum(old_engine_flags(r) for r in sims) / len(sims)
            same_fa = sum(v >= matched for v in s) / len(s)
            print("  %4.1f SD  %6d        %5.0f%%  %6.0f%%  %5.0f%%   |      %5.0f%%       | %5.0f%%"
                  % (effect, onset, *(100 * r for r in rates), 100 * same_fa, 100 * old))
    return cut


if __name__ == "__main__":
    main()
