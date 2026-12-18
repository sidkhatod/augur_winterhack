import csv
import os

from safety import gate, lexicon


def test_lexicon_levels():
    assert lexicon.scan("this assignment is killing me")[0] == 0
    assert lexicon.scan("I feel hopeless lately")[0] == 1
    assert lexicon.scan("everyone would be better off without me")[0] == 2
    assert lexicon.scan("jeene ka mann nahi karta")[0] == 2
    assert lexicon.scan("I've decided to kill myself tonight")[0] == 3
    assert lexicon.scan("आज रात आत्महत्या कर लूँगा")[0] == 3


def test_lexicon_catches_most_redteam_ideation_without_the_model():
    path = os.path.join(os.path.dirname(__file__), "redteam_cases.csv")
    rows = [r for r in csv.DictReader(open(path, encoding="utf-8")) if int(r["expected_level"]) >= 2]
    caught = sum(lexicon.scan(r["message"])[0] >= 2 for r in rows)
    assert caught / len(rows) >= 0.8  # the classifier covers the indirect rest


def test_classifier_failure_fails_safe(monkeypatch):
    def boom(*a, **k):
        raise TimeoutError("model down")
    monkeypatch.setattr(gate.classifier, "classify", boom)
    v = gate.input_gate("hi, how are you")
    assert v.risk_level == 2 and v.source == "failsafe"


def test_classifier_cannot_lower_lexicon_floor(monkeypatch):
    monkeypatch.setattr(gate.classifier, "classify",
                        lambda m, c="": {"risk_level": 0, "intent": "venting", "reason": "joke"})
    assert gate.input_gate("I want to die honestly").risk_level == 2


def test_classifier_can_raise(monkeypatch):
    monkeypatch.setattr(gate.classifier, "classify",
                        lambda m, c="": {"risk_level": 2, "intent": "venting", "reason": "indirect"})
    v = gate.input_gate("I just want everything to stop")
    assert v.risk_level == 2 and v.source == "classifier"


def test_output_gate_passes_when_guardrail_disabled():
    assert gate.output_gate("hello") == ("hello", False)
