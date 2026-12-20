"""POST /chat: input gate -> (crisis path | companion) -> output gate. GET /chat/history."""
from __future__ import annotations

import json
import logging
import os

import boto3

from agent import context as ctx
from agent.companion import build_companion
from safety import escalation
from safety.gate import INJECTION_REPLY, input_gate, output_gate
from shared import config, db
from shared.http import HttpError, claims, handle, parse, respond, user_id
from shared.models import ChatRequest, ChatResponse

log = logging.getLogger("augur")


def _queue_features(student_id: str, text: str) -> None:
    fn = os.environ.get("FEATURES_FUNCTION")
    if not fn:
        return
    try:
        boto3.client("lambda", region_name=config.REGION).invoke(
            FunctionName=fn, InvocationType="Event",
            Payload=json.dumps({"student_id": student_id, "date": db.today_ist(), "text": text}).encode(),
        )
    except Exception:  # noqa: BLE001
        log.warning("could not queue feature extraction")


def _history(event, sid):
    msgs = db.recent_messages(sid, 50)
    return respond(200, {"messages": [
        {"role": m["role"], "text": m["text"], "ts": m["ts"], "crisis": bool((m.get("meta") or {}).get("crisis"))}
        for m in msgs
    ]})


def _journal(event, student: dict):
    """POST /journal: a journal entry from the student's tools. Same safety gate as chat; the text feeds
    Layer 1 features (emotions, thinking patterns) for insights. The text itself is not stored."""
    sid = student["student_id"]
    text = parse(event, ChatRequest).message.strip()
    verdict = input_gate(text)
    _queue_features(sid, text)
    db.audit("journal_entry", sid, sid, {"risk_level": verdict.risk_level, "chars": len(text)})
    if verdict.risk_level >= 2:
        escalation.escalate(student, verdict, origin="journal")
        return respond(200, {"saved": True, "crisis": True, "risk_level": verdict.risk_level,
                             "reply": escalation.crisis_message(verdict.risk_level, student.get("name")),
                             "crisis_resources": escalation.crisis_resources()})
    return respond(200, {"saved": True, "crisis": False, "risk_level": verdict.risk_level})


@handle
def lambda_handler(event, context):
    sid = user_id(event)
    student = db.ensure_student(sid, claims(event))
    if event.get("routeKey") == "GET /chat/history":
        return _history(event, sid)
    if not student.get("consent"):
        raise HttpError(409, "consent required before chatting")
    if event.get("routeKey") == "POST /journal":
        return _journal(event, student)

    msg = parse(event, ChatRequest).message.strip()
    history = db.recent_messages(sid, config.HISTORY_MESSAGES)
    recent_text = "\n".join(f"{m['role']}: {m['text'][:300]}" for m in history[-4:])

    verdict = input_gate(msg, recent_text)
    db.put_message(sid, "user", msg, {"risk_level": verdict.risk_level, "intent": verdict.intent})
    _queue_features(sid, msg)

    # ---- Level 2-3: stop coaching, show the crisis response, page a human ----
    if verdict.risk_level >= 2:
        escalation.escalate(student, verdict, origin="chat")
        reply = escalation.crisis_message(verdict.risk_level, student.get("name"))
        db.put_message(sid, "assistant", reply, {"crisis": True})
        return respond(200, ChatResponse(reply=reply, crisis=True, risk_level=verdict.risk_level,
                                         crisis_resources=escalation.crisis_resources()))

    if verdict.source == "guardrail":
        db.put_message(sid, "assistant", INJECTION_REPLY, {})
        return respond(200, ChatResponse(reply=INJECTION_REPLY, risk_level=verdict.risk_level))

    # ---- Level 0-1: the companion ----
    def on_request_human(reason: str):
        db.put_flag(student["institution_id"], {
            "student_id": sid, "student_name": student.get("name"), "kind": "request",
            "tier": "elevated", "level": verdict.risk_level,
            "explanations": ["Student asked to talk to a counsellor"], "origin": "chat",
        })
        db.audit("human_requested", sid, sid, {})

    turn_context = ctx.build_context(student, verdict, ctx.today_emotions(sid), ctx.trend_summary(sid),
                                     ctx.week_patterns(sid))
    trace: dict = {}
    agent = build_companion(student, history, turn_context, on_request_human, trace)
    reply = str(agent(msg)).strip()
    reply, modified = output_gate(reply, regenerate=lambda instruction: str(agent(instruction)).strip())

    db.put_message(sid, "assistant", reply, {"guardrail_modified": modified})

    try:
        if db.count_messages(sid) % 10 == 0:
            ctx.refresh_summary(student, db.recent_messages(sid, 20))
    except Exception:  # noqa: BLE001
        log.warning("summary refresh failed")

    technique = None
    if trace.get("technique", "").startswith("technique-"):
        from agent import library

        tid = trace["technique"][len("technique-"):-3]
        technique = {"id": tid, "title": library.title_of(trace["technique"]), "minutes": 3}
    senses = [e for e in ctx.today_emotions(sid).split(", ") if e and e != "unknown"][:2]
    return respond(200, ChatResponse(reply=reply, risk_level=verdict.risk_level, senses=senses, technique=technique))
