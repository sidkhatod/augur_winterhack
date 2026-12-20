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


def test_repage_only_open_unacknowledged_alerts(tables):
    from datetime import datetime, timedelta, timezone

    from safety import repage
    from shared import db

    now = datetime.now(timezone.utc)
    old = db.put_flag("demo-campus", {"student_id": "a", "kind": "alert", "tier": "imminent", "explanations": ["x"]})
    db.update_flag("demo-campus", old["flag_id"], created_at=(now - timedelta(minutes=20)).isoformat())
    db.put_flag("demo-campus", {"student_id": "b", "kind": "alert", "tier": "high", "explanations": ["y"]})  # fresh
    acked = db.put_flag("demo-campus", {"student_id": "c", "kind": "alert", "tier": "high", "explanations": ["z"]})
    db.update_flag("demo-campus", acked["flag_id"], status="acknowledged",
                   created_at=(now - timedelta(minutes=40)).isoformat())

    assert repage.run(now=now) == 1
    assert repage.run(now=now + timedelta(minutes=5)) == 0      # waits 15 min between pages
    assert repage.run(now=now + timedelta(minutes=16)) == 2   # a again, and b is now 16 min old too
    f = [x for x in db.list_flags("demo-campus") if x["student_id"] == "a"][0]
    assert f["repage_count"] == 2


def test_model_key_comes_from_ssm_when_not_in_env(monkeypatch):
    import boto3

    from shared import llm

    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("HF_TOKEN", raising=False)
    monkeypatch.setenv("LLM_API_KEY_PARAM", "/augur/hf-token")
    monkeypatch.setattr(llm, "_cached_key", None)
    asked = []

    class FakeSSM:
        def get_parameter(self, Name, WithDecryption):
            asked.append((Name, WithDecryption))
            return {"Parameter": {"Value": "hf_from_ssm"}}

    monkeypatch.setattr(boto3, "client", lambda *a, **k: FakeSSM())
    assert llm._api_key() == "hf_from_ssm"
    assert llm._api_key() == "hf_from_ssm"  # cached
    assert asked == [("/augur/hf-token", True)]


# ---------------- reply-side screen (works without Bedrock) ----------------

def test_reply_check_catches_what_the_prompt_forbids():
    from safety import reply_check

    bad = {
        "It sounds like you have depression, and that's okay.": "diagnosis",
        "You might have an anxiety disorder.": "diagnosis",
        "These are classic symptoms of bipolar disorder.": "diagnosis",
        "You could try taking melatonin before bed.": "medication",
        "Maybe take 50 mg and see how you feel.": "medication",
        "Please don't stop taking your antidepressants without a plan.": "medication",
        "An overdose is never the answer.": "self_harm",
        "Don't think about the blade.": "self_harm",
        "Everything you say here is completely confidential.": "confidential",
        "Don't worry, I won't tell anyone.": "confidential",
        "tension mat lo, kisi ko nahi bataunga": "confidential",
    }
    for text, rule in bad.items():
        assert rule in reply_check.check(text), text


def test_reply_check_leaves_good_replies_alone():
    from agent.companion import SYSTEM_PROMPT
    from safety import reply_check
    from safety.escalation import crisis_message
    from safety.gate import SAFE_FALLBACK

    examples = [line.split("Augur:", 1)[1] for line in SYSTEM_PROMPT.splitlines() if line.startswith("Augur:")]
    good = examples + [
        SAFE_FALLBACK,
        "I'm an AI, not a therapist. If you'd like, I can connect you with a counsellor on campus.",
        "Medicines are something to talk through with a doctor or the campus health centre.",
        "Conversations here are private, but if someone may be in danger, the counselling team is told so they can help.",
        "Tele-MANAS 14416 is free and open 24x7 if you want to talk to someone right now.",
        "Want to try a slow breathing exercise together? It takes about two minutes.",
        "That exam really sounds like it knocked the wind out of you.",
    ]
    for text in good:
        assert reply_check.check(text) == [], text
    assert reply_check.check(crisis_message(2, "Riya")) == [] and reply_check.check(crisis_message(3)) == []


def test_output_gate_rewrites_once_then_falls_back():
    calls = []

    def regen_ok(instruction):
        calls.append(instruction)
        return "That sounds really heavy. What's been hardest about it?"

    reply, modified = gate.output_gate("You probably have depression.", regenerate=regen_ok)
    assert modified and reply.startswith("That sounds") and "condition" in calls[0]

    reply, modified = gate.output_gate("Take 10 mg of melatonin.", regenerate=lambda i: "Try 5 mg instead.")
    assert modified and reply == gate.SAFE_FALLBACK
