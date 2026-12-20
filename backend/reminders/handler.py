"""Daily check-in reminders by email (Amazon SES).

EventBridge runs this every 30 minutes. A student who turned reminders on gets one short email at their
chosen time (IST, rounded to the half hour) if they haven't checked in yet that day. The email carries no
health information: just a nudge and a link. Also used by POST /me/reminder/test.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

import boto3

from shared import config, db

log = logging.getLogger("augur")
IST = timezone(timedelta(hours=5, minutes=30))

SUBJECT = "Your 20-second check-in with Augur"


def body(alias: str) -> str:
    link = config.APP_URL or "the Augur app"
    return (f"Hi {alias},\n\nA gentle nudge for today's check-in. It takes about 20 seconds, and it's how Augur "
            f"notices early when things are getting harder.\n\nOpen Augur: {link}\n\n"
            "If you need someone right now: Tele-MANAS 14416 (free, 24x7). Emergency: 112.\n\n"
            "You're getting this because you turned on daily reminders. Turn them off any time in Augur's settings.")


def send(to: str, alias: str) -> bool:
    if not (config.SENDER_EMAIL and to):
        log.warning("reminder not sent: sender or recipient missing")
        return False
    try:
        boto3.client("sesv2", region_name=config.REGION).send_email(
            FromEmailAddress=f"Augur <{config.SENDER_EMAIL}>",
            Destination={"ToAddresses": [to]},
            Content={"Simple": {"Subject": {"Data": SUBJECT}, "Body": {"Text": {"Data": body(alias)}}}},
        )
        return True
    except Exception:  # noqa: BLE001 - SES sandbox refuses unverified recipients; never crash the job
        log.exception("reminder email failed")
        return False


def slot(now: datetime) -> str:
    return f"{now.hour:02d}:{'00' if now.minute < 30 else '30'}"


def due(student: dict, now: datetime) -> bool:
    r = student.get("reminder") or {}
    if not r.get("enabled") or r.get("time", "21:30") != slot(now):
        return False
    return db.get_checkin(student["student_id"], now.date().isoformat()) is None


def lambda_handler(event, context):
    now = datetime.now(IST)
    sent = 0
    for s in db.students_in_institution(config.DEFAULT_INSTITUTION):
        if due(s, now) and send(s.get("reminder_email") or s.get("email", ""), s.get("name") or "there"):
            sent += 1
    log.info("reminders sent: %d at %s IST", sent, slot(now))
    return {"sent": sent, "slot": slot(now)}
