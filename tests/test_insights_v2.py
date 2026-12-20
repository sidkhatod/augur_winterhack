import random
from datetime import date, timedelta

from calibrate_insights import simulate
from demo_data import generate
from insights import bayes, feedback

TODAY = date(2026, 12, 20)


def _cohort(seed):
    d = generate(TODAY, seed)
    by = {}
    for r in d["checkins"]:
        by.setdefault(r["student_id"], []).append(r)
    return d, by


def test_demo_cohort_scores_separate_personas_from_everyone_else():
    for seed in (1, 2, 3, 7):
        d, by = _cohort(seed)
        priors = bayes.cohort_priors(by)
        tiers = {s["name"]: bayes.analyse(by[s["student_id"]], TODAY, priors)["tier"] for s in d["students"]}
        assert tiers["Meera"] == "high"
        assert bayes.TIERS_ORDER.index(tiers["Aarav"]) >= bayes.TIERS_ORDER.index("elevated")
        others = [n for n in tiers if n not in ("Meera", "Aarav", "Kabir")]
        assert all(tiers[n] == "none" for n in others), tiers


def test_stable_students_mostly_score_low_and_declines_score_high():
    rng = random.Random(11)
    stable = [bayes.analyse(simulate(rng), TODAY, bayes.DEFAULT_PRIORS)["score"] for _ in range(60)]
    decline = [bayes.analyse(simulate(rng, 1.5, 7), TODAY, bayes.DEFAULT_PRIORS)["score"] for _ in range(60)]
    assert sorted(stable)[30] < 25            # median stable student is low
    assert sorted(decline)[30] > 72           # median clear decline reaches 'elevated'
    assert sum(s >= 72 for s in stable) <= 6  # roughly the 4% false-alarm target (10% slack)


def test_score_has_interval_confidence_and_drivers():
    d, by = _cohort(7)
    a = bayes.analyse(by["demo-meera"], TODAY, bayes.cohort_priors(by))
    lo, hi = a["interval_80"]
    assert lo <= a["score"] <= hi
    assert a["confidence"] in {"low", "medium", "high"}
    assert any(line.startswith("Mood") for line in a["drivers"])
    assert any("Hopelessness" in line for line in a["drivers"])  # text features now count


def test_days_without_text_are_missing_not_zero():
    rows = [{"date": (TODAY - timedelta(days=i)).isoformat(), "mood": 6} for i in range(20)]
    s = bayes.daily_series(rows)
    assert s["neg_affect"] == [] and s["hopelessness"] == []
    a = bayes.analyse(rows, TODAY, bayes.DEFAULT_PRIORS)
    assert a["features"]["hopelessness"] == 0.0


def test_missed_checkins_are_evidence():
    base = [{"date": (TODAY - timedelta(days=i)).isoformat(), "mood": 7, "sleep_hours": 7}
            for i in range(7, 28)]
    regular = base + [{"date": (TODAY - timedelta(days=i)).isoformat(), "mood": 7, "sleep_hours": 7} for i in range(7)]
    patchy = base + [{"date": (TODAY - timedelta(days=6)).isoformat(), "mood": 7, "sleep_hours": 7}]
    a = bayes.analyse(regular, TODAY, bayes.DEFAULT_PRIORS)
    b = bayes.analyse(patchy, TODAY, bayes.DEFAULT_PRIORS)
    assert b["features"]["engagement_drop"] > 0.8 > a["features"]["engagement_drop"]
    assert b["score"] > a["score"]
    assert b["confidence"] == "low"


def test_change_point_finds_the_start_of_a_decline():
    series = [((TODAY - timedelta(days=i)).isoformat(), 7.0 + (0.2 if i % 2 else -0.2)) for i in range(27, 9, -1)]
    series += [((TODAY - timedelta(days=i)).isoformat(), 4.0 + (0.2 if i % 2 else -0.2)) for i in range(9, -1, -1)]
    cp = bayes.change_point(series, 0.6, -1, TODAY)
    assert cp["p_worse_change"] > 0.9
    assert cp["since"] == (TODAY - timedelta(days=9)).isoformat()


def test_autocorrelation_is_bounded_and_widens_uncertainty():
    rising = [((TODAY - timedelta(days=i)).isoformat(), float(28 - i)) for i in range(28)]
    assert 0.0 <= bayes.lag1_autocorr(rising) <= 0.8
    a = bayes.shift_posterior([4, 4, 5], [7, 7, 6, 7, 8, 7], (6.5, 1.2), -1, rho=0.0)
    b = bayes.shift_posterior([4, 4, 5], [7, 7, 6, 7, 8, 7], (6.5, 1.2), -1, rho=0.6)
    assert b["effect_sd"] > a["effect_sd"]


def _flag(features, outcome):
    return {"kind": "trend", "outcome": outcome, "score": {"features": features}}


def test_feedback_needs_enough_labels_of_both_kinds():
    flags = [_flag({"mood": 1.0}, "confirmed") for _ in range(30)]
    w, info = feedback.weights_for(flags)
    assert info["weights"] == "prior" and w == bayes.WEIGHTS_PRIOR


def test_feedback_moves_weights_towards_what_counsellors_confirm():
    # Counsellors confirm flags driven by sleep, and dismiss flags driven by academic load.
    flags = [_flag({"sleep_hours": 1.0}, "confirmed") for _ in range(15)]
    flags += [_flag({"academic_load": 1.0}, "not_a_concern") for _ in range(15)]
    w, info = feedback.weights_for(flags)
    assert info["weights"] == "fitted" and info["labels"] == 30
    assert w["sleep_hours"] > bayes.WEIGHTS_PRIOR["sleep_hours"]
    assert w["academic_load"] < bayes.WEIGHTS_PRIOR["academic_load"]
    # the prior keeps untouched features where they were
    assert abs(w["hopelessness"] - bayes.WEIGHTS_PRIOR["hopelessness"]) < 0.05
