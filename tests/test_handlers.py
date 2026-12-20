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


def test_clients_session_requests_and_notes(tables):
    from counsellor import handler as counsellor
    from shared import db
    from student import handler as student

    student.lambda_handler(api_event("GET /me", sub="stu-7"), None)
    r = student.lambda_handler(api_event("POST /me/session-request", sub="stu-7", body={"preferred": "evenings"}), None)
    assert json.loads(r["body"])["session"]["status"] == "waiting"
    flag = next(f for f in db.list_flags("demo-campus") if f["kind"] == "request")

    def c(route, body=None):
        return counsellor.lambda_handler(api_event(route, sub="c-1", groups="counsellors", body=body), None)
    c("POST /flags/outcome", {"flag_id": flag["flag_id"], "outcome": "confirmed"})
    clients = json.loads(c("GET /clients")["body"])["clients"]
    assert [x["student_id"] for x in clients] == ["stu-7"]

    c("POST /clients/note", {"student_id": "stu-7", "text": "First session went well.", "kind": "session",
                             "next_session": "2026-12-24T16:00", "next_followup": "2026-12-22"})
    client = json.loads(c("GET /clients")["body"])["clients"][0]
    assert client["sessions"] == 1 and client["next_session"] == "2026-12-24T16:00"
    me = json.loads(student.lambda_handler(api_event("GET /me", sub="stu-7"), None)["body"])
    assert me["session"]["status"] == "scheduled"

    c("POST /clients/status", {"student_id": "stu-7", "status": "closed"})
    assert json.loads(c("GET /clients")["body"])["clients"] == []


def test_exercise_log_feeds_companion_follow_up(tables):
    from shared import db
    from student import handler as student

    student.lambda_handler(api_event("GET /me", sub="stu-8"), None)
    student.lambda_handler(api_event("POST /me/exercise", sub="stu-8", body={"technique": "slow breathing", "helpfulness": 4}), None)
    assert db.get_student("stu-8")["last_exercise"]["technique"] == "slow breathing"


def test_v2_student_routes_alias_chips_summary_reminder(tables, monkeypatch):
    from datetime import date, timedelta

    from shared import db
    from student import handler as student
    from checkin import handler as checkin

    me = json.loads(student.lambda_handler(api_event("GET /me", sub="stu-v2"), None)["body"])
    assert me["name"]  # alias or given name
    student.lambda_handler(api_event("PUT /me/consent", sub="stu-v2", body={"trend_analysis": True, "counsellor_flags": True,
                                                                            "counsellor_excerpts": False, "model_improvement": False}), None)
    r = student.lambda_handler(api_event("PUT /me/alias", sub="stu-v2", body={"alias": "Quiet Falcon"}), None)
    assert json.loads(r["body"])["name"] == "Quiet Falcon"

    r = checkin.lambda_handler(api_event("POST /checkins", sub="stu-v2", body={
        "mood": 4, "sleep_hours": 4.5, "stress": 7, "social_contact": 0, "tags": ["anxious", "lonely", "exam prep", "under 5h"]}), None)
    row = json.loads(r["body"])["checkin"]
    assert row["journal_features"]["emotions"] == ["anxiety", "loneliness"] and "exams" in row["journal_features"]["topics"]

    today = date.fromisoformat(db.today_ist())
    for i in range(1, 12):
        db.put_checkin("stu-v2", (today - timedelta(days=i)).isoformat(),
                       {"mood": 7 if i > 6 else 4, "sleep_hours": 7.5 if i > 6 else 5, "stress": 5, "social_contact": 2})
    s = json.loads(student.lambda_handler(api_event("GET /me/summary", sub="stu-v2"), None)["body"])
    assert s["enough_data"] and "Sleep" in s["measured"]
    for word in ("depress", "disorder", "impairment"):
        assert word not in json.dumps(s).lower()

    r = student.lambda_handler(api_event("POST /me/session-request", sub="stu-v2", body={"slot": "Mon 3:30 PM", "include_themes": False}), None)
    flag = next(f for f in db.list_flags("demo-campus") if f.get("student_id") == "stu-v2")
    assert "shared" not in flag["shared_summary"] and "measured" in flag["shared_summary"] and flag["identity_shared"] is False

    r = student.lambda_handler(api_event("PUT /me/reminder", sub="stu-v2", body={"enabled": True, "time": "21:30", "email": "me@example.com"}), None)
    assert json.loads(r["body"])["email"] == "me@example.com"
    from reminders.handler import IST, due
    from datetime import datetime
    st = db.get_student("stu-v2")
    assert due(st, datetime(2030, 1, 1, 21, 40, tzinfo=IST)) is True     # no check-in that day
    assert due(st, datetime(2030, 1, 1, 20, 40, tzinfo=IST)) is False    # wrong time


def test_counsellor_workspace_pipeline_invite_plan_and_protocol(tables):
    from counsellor import handler as counsellor
    from shared import db
    from student import handler as student

    def c(route, body=None):
        return json.loads(counsellor.lambda_handler(api_event(route, sub="c-1", groups="counsellors", body=body), None)["body"])

    student.lambda_handler(api_event("GET /me", sub="stu-w"), None)
    flag = db.put_flag("demo-campus", {"student_id": "stu-w", "student_name": "Secret Name", "kind": "trend", "tier": "high",
                                       "explanations": ["Mood this week is lower than their own usual (3.0 vs 6.0)"], "origin": "insights"})
    rows = c("GET /pipeline")["students"]
    row = next(r for r in rows if r["student_id"] == "stu-w")
    assert row["stage"] == "New" and row["aug_id"].startswith("AUG-") and row["name"] is None and row["respond_by"]
    assert row["signal"] == "Mood this week is lower than their own usual"

    c("POST /invite", {"student_id": "stu-w", "slots": ["Sat 11:00", "Sun 4:00"]})
    me = json.loads(student.lambda_handler(api_event("GET /me", sub="stu-w"), None)["body"])
    assert me["invite"]["slots"] == ["Sat 11:00", "Sun 4:00"]
    assert next(r for r in c("GET /pipeline")["students"] if r["student_id"] == "stu-w")["stage"] == "Contacted"
    student.lambda_handler(api_event("POST /me/invite", sub="stu-w", body={"action": "not_now"}), None)
    assert json.loads(student.lambda_handler(api_event("GET /me", sub="stu-w"), None)["body"])["invite"] is None

    c("POST /clients/plan", {"student_id": "stu-w", "modules": [{"id": "slow-breathing", "title": "Slow breathing", "target": 7}]})
    student.lambda_handler(api_event("POST /me/exercise", sub="stu-w", body={"technique": "Slow breathing"}), None)
    me = json.loads(student.lambda_handler(api_event("GET /me", sub="stu-w"), None)["body"])
    assert me["plan"][0]["done"] == 1

    alert = db.put_flag("demo-campus", {"student_id": "stu-w", "kind": "alert", "tier": "imminent", "explanations": ["x"], "origin": "chat"})
    r = c("POST /alerts/step", {"flag_id": alert["flag_id"], "step": 1})
    assert "1" in r["protocol"]
    assert next(r for r in c("GET /pipeline")["students"] if r["student_id"] == "stu-w")["consent"] == "Emergency"
    c("POST /flags/outcome", {"flag_id": alert["flag_id"], "outcome": "safe_plan"})
    assert flag["flag_id"]


def test_winter_break_watch(tables):
    from counsellor import handler as counsellor
    from shared import db
    from student import handler as student

    student.lambda_handler(api_event("GET /me", sub="stu-wb"), None)
    student.lambda_handler(api_event("PUT /me/winter", sub="stu-wb", body={"staying_back": True}), None)
    db.update_student("stu-wb", score_history=[{"date": "2026-12-20", "score": 80.0, "tier": "elevated"}])
    r = json.loads(counsellor.lambda_handler(api_event("GET /winter", sub="c-1", groups="counsellors"), None)["body"])
    assert r["staying_back"] == 1 and r["watch"][0]["aug_id"].startswith("AUG-")
