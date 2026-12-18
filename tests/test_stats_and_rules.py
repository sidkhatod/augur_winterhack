from datetime import date

from demo_data import generate
from insights.rules import evaluate, load_rules
from insights.stats import mann_kendall, mann_whitney_less
from insights.trend import build_reports


def test_mann_kendall_known_values():
    # reference values from pymannkendall.original_test
    v = [7.1, 6.8, 7.0, 6.5, 6.6, 6.1, 6.3, 5.9, 5.6, 5.8, 5.2, 5.0, 4.9, 4.6]
    r = mann_kendall(v)
    assert r["trend"] == "decreasing" and r["p"] < 0.001 and r["slope"] < 0


def test_mann_kendall_flat_and_short():
    assert mann_kendall([5, 5, 5, 5, 5, 5])["trend"] == "no trend"
    assert mann_kendall([1, 2, 3])["trend"] == "insufficient data"


def test_mann_whitney_direction():
    assert mann_whitney_less([2, 3, 2, 3, 2], [7, 8, 7, 6, 8, 7]) < 0.01
    assert mann_whitney_less([8, 9, 8, 9], [2, 3, 2, 3]) > 0.9
    assert mann_whitney_less([1, 2], [3, 4, 5]) is None


def test_rules_file_is_valid():
    rules = load_rules()
    assert {r["tier"] for r in rules} <= {"watch", "elevated", "high"}
    assert len({r["id"] for r in rules}) == len(rules)


def test_demo_personas_flag_exactly_as_designed():
    today = date(2026, 12, 19)
    for seed in (1, 2, 3, 7):
        d = generate(today, seed)
        prev = {f["student_id"]: f["tier"] for f in d["flags"]}
        flagged = {}
        for s in d["students"]:
            rows = [r for r in d["checkins"] if r["student_id"] == s["student_id"]]
            ev = evaluate(build_reports(rows, today), prev.get(s["student_id"]))
            if ev["tier"] != "none":
                flagged[s["name"]] = {f["id"] for f in ev["fired"]}
        assert set(flagged) == {"Aarav", "Meera", "Kabir"}
        assert "withdrawal_and_poor_sleep" in flagged["Aarav"]
        assert "low_mood_shift" in flagged["Meera"]
        assert "went_quiet" in flagged["Kabir"]
