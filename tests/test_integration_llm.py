"""End-to-end: real Strands agent + real OpenAI SDK against a fake OpenAI-compatible server.

This exercises exactly the path used with Hugging Face Inference Providers: the safety classifier
(forced tool call), the companion agent's tool loop, the output gate and message storage.
"""
import json

import pytest
from conftest import api_event
from fake_openai import FakeOpenAI


@pytest.fixture
def fake_model(monkeypatch):
    from shared import llm

    fake = FakeOpenAI()
    monkeypatch.setattr(llm, "LLM_API", "hf")
    monkeypatch.setattr(llm, "LLM_BASE_URL", fake.url)
    monkeypatch.setattr(llm, "REASONING_EFFORT", "low")
    yield fake
    fake.close()


def _consent():
    from student import handler as student

    student.lambda_handler(api_event("PUT /me/consent", body={}), None)


def test_chat_end_to_end_with_tool_loop(tables, fake_model):
    from chat import handler as chat

    _consent()
    r = chat.lambda_handler(api_event("POST /chat", body={"message": "exams next week, I'll fail everything"}), None)
    body = json.loads(r["body"])
    assert r["statusCode"] == 200, body
    assert body["crisis"] is False and "decatastrophising" in body["reply"]

    reqs = fake_model.requests
    triage = [q for q in reqs if any(t["function"]["name"] == "record_triage" for t in q.get("tools") or [])]
    agent = [q for q in reqs if any(t["function"]["name"] == "search_cbt_library" for t in q.get("tools") or [])]
    assert len(triage) == 1 and triage[0]["tool_choice"] == {"type": "function", "function": {"name": "record_triage"}}
    assert len(agent) == 2  # tool call, then the answer after the tool result
    assert any(m.get("role") == "tool" for m in agent[1]["messages"])
    assert agent[0]["model"] == "openai/gpt-oss-120b:fastest"
    assert all(q.get("reasoning_effort") == "low" for q in reqs)
    # The system prompt carries the per-turn context
    system = agent[0]["messages"][0]["content"]
    system_text = system if isinstance(system, str) else json.dumps(system)
    assert "Intent of this message: technique" in system_text

    hist = json.loads(chat.lambda_handler(api_event("GET /chat/history"), None)["body"])["messages"]
    assert [m["role"] for m in hist] == ["user", "assistant"]


def test_chat_crisis_skips_agent_with_real_classifier(tables, fake_model):
    from chat import handler as chat

    _consent()
    fake_model.triage_level = 3
    r = chat.lambda_handler(api_event("POST /chat", body={"message": "I have made up my mind about tonight"}), None)
    body = json.loads(r["body"])
    assert body["crisis"] is True and "14416" in body["reply"]
    assert not any(any(t["function"]["name"] == "search_cbt_library" for t in q.get("tools") or [])
                   for q in fake_model.requests)
    flags = tables.Table("augur-flags").scan()["Items"]
    assert flags and flags[0]["tier"] == "imminent"


def test_json_calls_fall_back_when_named_tool_choice_is_rejected(fake_model):
    from features.extract import extract

    fake_model.reject_named_tool_choice = True
    feats = extract("I failed and now everything is ruined")
    assert feats["emotions"] == ["anxiety"] and "catastrophising" in feats["distortions"]
    choices = [q.get("tool_choice") for q in fake_model.requests]
    assert choices[0] == {"type": "function", "function": {"name": "record_features"}} and choices[1] == "required"


def test_insights_soap_with_real_llm_path(tables, fake_model):
    from datetime import date

    from demo_data import generate
    from insights import nightly
    from shared import db

    data = generate(date.fromisoformat(db.today_ist()))
    for s in data["students"]:
        tables.Table("augur-students").put_item(Item=db.to_ddb(s))
    for r in data["checkins"]:
        tables.Table("augur-checkins").put_item(Item=db.to_ddb(r))
    r = nightly.lambda_handler(api_event("POST /admin/run-insights", sub="c-1", groups="counsellors"), None)
    assert {x["student_id"] for x in json.loads(r["body"])["flagged"]} == {"demo-aarav", "demo-meera", "demo-kabir"}
    soap = [f["soap"] for f in db.list_flags("demo-campus") if f.get("kind") == "trend"]
    assert soap and all(s["plan"] == "p" for s in soap)
