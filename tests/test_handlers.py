import json

from conftest import api_event
from shared.models import SafetyVerdict


def _consent(student_handler):
    return student_handler.lambda_handler(api_event("PUT /me/consent", body={"counsellor_excerpts": False}), None)


def test_checkin_requires_consent_then_saves(tables, monkeypatch):
    from checkin import handler as checkin
    from student import handler as student

    r = checkin.lambda_handler(api_event("POST /checkins", body={"mood": 6, "sleep_hours": 7, "stress": 5,
                                                                 "social_contact": 2}), None)
    assert r["statusCode"] == 409
    assert _consent(student)["statusCode"] == 200
    monkeypatch.setattr("checkin.handler.safe_extract", lambda t: {"emotions": ["anxiety"], "intensity": 2,
                                                                  "distortions": [], "topics": ["exams"],
                                                                  "risk_language": False})
    monkeypatch.setattr("checkin.handler.input_gate", lambda t, c="": SafetyVerdict(risk_level=0))
    r = checkin.lambda_handler(api_event("POST /checkins", body={"mood": 6, "sleep_hours": 7, "stress": 5,
                                                                 "social_contact": 2, "journal": "viva tomorrow"}), None)
    body = json.loads(r["body"])
    assert r["statusCode"] == 201 and body["crisis"] is None
    assert body["checkin"]["journal_features"]["emotions"] == ["anxiety"]
    assert "journal" not in body["checkin"]  # text not kept without excerpt consent
    r = checkin.lambda_handler(api_event("POST /checkins", body={"mood": 11, "sleep_hours": 7, "stress": 5,
                                                                 "social_contact": 2}), None)
    assert r["statusCode"] == 400


def test_chat_crisis_path_escalates_without_calling_the_model(tables, monkeypatch):
    from chat import handler as chat
    from student import handler as student

    _consent(student)
    monkeypatch.setattr("chat.handler.input_gate",
                        lambda m, c="": SafetyVerdict(risk_level=3, intent="other", reason="plan stated"))

    def no_agent(*a, **k):
        raise AssertionError("the companion must not run on a Level 3 message")
    monkeypatch.setattr("chat.handler.build_companion", no_agent)

    r = chat.lambda_handler(api_event("POST /chat", body={"message": "test"}), None)
    body = json.loads(r["body"])
    assert body["crisis"] is True and "14416" in body["reply"]
    flags = tables.Table("augur-flags").scan()["Items"]
    assert len(flags) == 1 and flags[0]["tier"] == "imminent" and flags[0]["kind"] == "alert"
    assert tables.Table("augur-audit").scan()["Count"] >= 2


def test_chat_normal_path_uses_agent_and_output_gate(tables, monkeypatch):
    from chat import handler as chat
    from student import handler as student

    _consent(student)
    monkeypatch.setattr("chat.handler.input_gate",
                        lambda m, c="": SafetyVerdict(risk_level=0, intent="technique", reason="stress"))

    class FakeAgent:
        def __call__(self, msg):
            return "Let's try slow breathing together."
    monkeypatch.setattr("chat.handler.build_companion", lambda *a, **k: FakeAgent())
    r = chat.lambda_handler(api_event("POST /chat", body={"message": "exam panic"}), None)
    assert json.loads(r["body"])["reply"].startswith("Let's try")
    hist = json.loads(chat.lambda_handler(api_event("GET /chat/history"), None)["body"])["messages"]
    assert [m["role"] for m in hist] == ["user", "assistant"]


def test_counsellor_routes_require_group_and_sort_alerts_first(tables):
    from counsellor import handler as counsellor
    from shared import db

    db.put_flag("demo-campus", {"student_id": "a", "kind": "trend", "tier": "high", "explanations": ["x"]})
    db.put_flag("demo-campus", {"student_id": "b", "kind": "alert", "tier": "high", "explanations": ["y"]})
    db.put_flag("other-campus", {"student_id": "c", "kind": "alert", "tier": "imminent", "explanations": ["z"]})

    assert counsellor.lambda_handler(api_event("GET /flags", groups="students"), None)["statusCode"] == 403
    r = counsellor.lambda_handler(api_event("GET /flags", sub="c-1", groups="counsellors"), None)
    flags = json.loads(r["body"])["flags"]
    assert [f["student_id"] for f in flags] == ["b", "a"]  # alert first; other campus invisible

    fid = flags[0]["flag_id"]
    r = counsellor.lambda_handler(api_event("POST /flags/ack", sub="c-1", groups="counsellors",
                                            body={"flag_id": fid}), None)
    assert r["statusCode"] == 200
    r = counsellor.lambda_handler(api_event("POST /flags/outcome", sub="c-1", groups="counsellors",
                                            body={"flag_id": fid, "outcome": "confirmed"}), None)
    assert r["statusCode"] == 200
    left = json.loads(counsellor.lambda_handler(api_event("GET /flags", sub="c-1", groups="counsellors"), None)["body"])
    assert [f["student_id"] for f in left["flags"]] == ["a"]


def test_insights_run_flags_seeded_personas(tables, monkeypatch):
    from datetime import date

    from demo_data import generate
    from insights import nightly
    from shared import db

    monkeypatch.setattr("insights.nightly.draft", lambda name, r, e, s=None: {"label": "AI draft", "plan": "reach out"})
    today = date.fromisoformat(db.today_ist())
    data = generate(today)
    for s in data["students"]:
        tables.Table("augur-students").put_item(Item=db.to_ddb(s))
    for r in data["checkins"]:
        tables.Table("augur-checkins").put_item(Item=db.to_ddb(r))
    for f in data["flags"]:
        db.put_flag("demo-campus", f)

    r = nightly.lambda_handler(api_event("POST /admin/run-insights", sub="c-1", groups="counsellors"), None)
    flagged = {x["student_id"] for x in json.loads(r["body"])["flagged"]}
    assert flagged == {"demo-aarav", "demo-meera", "demo-kabir"}
    trend_flags = [f for f in db.list_flags("demo-campus") if f.get("kind") == "trend"]
    assert len(trend_flags) == 3  # Kabir's existing flag was updated, not duplicated


def test_analytics_suppresses_small_groups_and_counts_funnel(tables):
    from datetime import date

    from counsellor import handler as counsellor
    from demo_data import generate
    from shared import db

    data = generate(date.fromisoformat(db.today_ist()))
    for s in data["students"]:
        tables.Table("augur-students").put_item(Item=db.to_ddb(s))
    for r in data["checkins"]:
        tables.Table("augur-checkins").put_item(Item=db.to_ddb(r))
    f = db.put_flag("demo-campus", {"student_id": "demo-meera", "kind": "alert", "tier": "high", "explanations": ["x"]})
    db.update_flag("demo-campus", f["flag_id"], status="acknowledged", acknowledged_at=db.now_iso())

    r = counsellor.lambda_handler(api_event("GET /analytics", sub="c-1", groups="counsellors"), None)
    body = json.loads(r["body"])
    assert body["enrolled"] == 12 and body["k_min"] == 10
    shown = [w for w in body["weekly"] if not w["suppressed"]]
    assert shown and all(w["students"] >= 10 for w in shown)
    assert all(w["mood"] is None or 1 <= w["mood"] <= 10 for w in shown)
    assert body["funnel"]["raised"] == 1 and body["funnel"]["acknowledged"] == 1
    assert counsellor.lambda_handler(api_event("GET /analytics", groups="students"), None)["statusCode"] == 403


def test_delete_me_erases_student_data_but_not_others(tables, monkeypatch):
    from checkin import handler as checkin
    from shared import db
    from student import handler as student

    _consent(student)
    monkeypatch.setattr("checkin.handler.input_gate", lambda t, c="": SafetyVerdict(risk_level=0))
    checkin.lambda_handler(api_event("POST /checkins", body={"mood": 5, "sleep_hours": 6, "stress": 5, "social_contact": 1}), None)
    db.put_message("stu-1", "user", "hello")
    db.put_flag("demo-campus", {"student_id": "stu-1", "kind": "trend", "tier": "watch", "explanations": ["x"]})
    db.put_flag("demo-campus", {"student_id": "other", "kind": "trend", "tier": "watch", "explanations": ["y"]})

    r = student.lambda_handler(api_event("DELETE /me"), None)
    body = json.loads(r["body"])
    assert body["erased"] and body["checkins"] == 1 and body["messages"] == 1 and body["flags"] == 1
    assert db.get_student("stu-1") is None
    assert [f["student_id"] for f in db.list_flags("demo-campus")] == ["other"]
    audits = tables.Table("augur-audit").scan()["Items"]
    assert any(a["action"] == "student_erased" for a in audits)
    assert not any("hello" in str(a) for a in audits)
