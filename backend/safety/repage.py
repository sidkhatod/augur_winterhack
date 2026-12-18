"""Re-page crisis alerts nobody has acknowledged. Runs every 5 minutes (EventBridge).

An open alert older than REPAGE_AFTER_MIN is paged again, at most every REPAGE_AFTER_MIN,
up to MAX_REPAGES times. Each re-page is written to the audit log.
"""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta, timezone

import boto3

from shared import config, db

log = logging.getLogger("augur")
REPAGE_AFTER_MIN = 15
MAX_REPAGES = 4


def due(flag: dict, now: datetime) -> bool:
    if flag.get("kind") != "alert" or flag.get("status") != "open":
        return False
    if int(flag.get("repage_count", 0)) >= MAX_REPAGES:
        return False
    last = flag.get("repaged_at") or flag.get("created_at")
    return now - datetime.fromisoformat(last) >= timedelta(minutes=REPAGE_AFTER_MIN)


def run(institution_id: str | None = None, now: datetime | None = None) -> int:
    now = now or datetime.now(timezone.utc)
    inst = institution_id or config.DEFAULT_INSTITUTION
    sent = 0
    for f in db.list_flags(inst):
        if not due(f, now):
            continue
        count = int(f.get("repage_count", 0)) + 1
        waited = int((now - datetime.fromisoformat(f["created_at"])).total_seconds() // 60)
        try:
            if config.ALERT_TOPIC_ARN:
                boto3.client("sns", region_name=config.REGION).publish(
                    TopicArn=config.ALERT_TOPIC_ARN,
                    Subject=f"[Augur] REMINDER {count}: unacknowledged {str(f.get('tier', '')).upper()} alert ({waited} min)",
                    Message=json.dumps({
                        "student": f.get("student_name"), "student_id": f.get("student_id"),
                        "tier": f.get("tier"), "waiting_minutes": waited, "flag_id": f["flag_id"],
                        "action": "This alert has not been acknowledged. Open the Augur dashboard now, "
                                  "or ask the next on-call counsellor to.",
                    }, indent=2),
                )
        except Exception:  # noqa: BLE001
            log.exception("re-page publish failed")
            continue
        db.update_flag(inst, f["flag_id"], repaged_at=now.isoformat(timespec="microseconds"), repage_count=count)
        db.audit("alert_repaged", "system", f.get("student_id", ""), {"flag_id": f["flag_id"], "count": count})
        sent += 1
    return sent


def lambda_handler(event, context):
    n = run()
    log.info("re-paged %d alerts", n)
    return {"repaged": n}
