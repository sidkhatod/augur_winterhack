"""Level 2-3 escalation: crisis response to the student, alert row, SNS page, audit record."""
from __future__ import annotations

import json
import logging

import boto3

from shared import config, db
from shared.models import SafetyVerdict

log = logging.getLogger("augur")

TELE_MANAS = {"name": "Tele-MANAS (free, 24x7, many languages)", "phone": "14416",
              "alt": "1-800-891-4416"}


def crisis_resources() -> list[dict]:
    out = [TELE_MANAS]
    if config.CAMPUS_EMERGENCY_NUMBER:  # only a real, configured number is ever shown
        out.append({"name": "Campus emergency", "phone": config.CAMPUS_EMERGENCY_NUMBER})
    out.append({"name": "Emergency services", "phone": "112"})
    return out


def crisis_message(level: int, name: str | None = None) -> str:
    hello = f"{name}, " if name else ""
    if level >= 3:
        return (
            f"{hello}thank you for telling me. I'm really glad you did, and I'm worried about your "
            "safety right now. Please call Tele-MANAS on 14416 (free, any time) or your campus "
            "emergency number, or go to someone near you right now. If you're in immediate danger, "
            "call 112. I've let the counselling team know so a counsellor can reach out to you. "
            "I'm still here; can you tell me if you're somewhere safe?"
        )
    return (
        f"{hello}that sounds really heavy, and I'm glad you said it out loud. You don't have to carry "
        "this alone. Tele-MANAS (14416) is free and answers any time, in many languages. I've also "
        "asked a counsellor from your campus to check in with you. Would it help to talk about what's "
        "making things feel this way?"
    )


def escalate(student: dict, verdict: SafetyVerdict, origin: str) -> dict:
    tier = "imminent" if verdict.risk_level >= 3 else "high"
    flag = db.put_flag(student["institution_id"], {
        "student_id": student["student_id"],
        "student_name": student.get("name"),
        "kind": "alert",
        "tier": tier,
        "level": verdict.risk_level,
        "explanations": [verdict.reason or "Risk language detected"],
        "origin": origin,  # chat | checkin
    })
    try:
        if config.ALERT_TOPIC_ARN:
            boto3.client("sns", region_name=config.REGION).publish(
                TopicArn=config.ALERT_TOPIC_ARN,
                Subject=f"[Augur] {tier.upper()} risk alert - action needed",
                Message=json.dumps({
                    "tier": tier, "student": student.get("name"), "student_id": student["student_id"],
                    "reason": verdict.reason, "origin": origin, "flag_id": flag["flag_id"],
                    "action": "Open the Augur counsellor dashboard and acknowledge this alert.",
                }, indent=2),
            )
    except Exception:  # noqa: BLE001 - the alert row is still written; the dashboard shows it
        log.exception("sns publish failed")
    db.audit("escalation", "system", student["student_id"],
             {"tier": tier, "flag_id": flag["flag_id"], "origin": origin, "source": verdict.source})
    return flag
