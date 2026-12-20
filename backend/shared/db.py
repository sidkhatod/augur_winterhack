"""Thin DynamoDB repositories. Every query is scoped by student or institution ID."""
from __future__ import annotations

import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

import boto3
from boto3.dynamodb.conditions import Key

from . import config

_ddb = None  # main-thread resource (tests reset this)
_local = threading.local()


def ddb():
    """boto3 resources are not thread-safe, so each worker thread gets its own."""
    global _ddb
    if threading.current_thread() is threading.main_thread():
        if _ddb is None:
            _ddb = boto3.resource("dynamodb", region_name=config.REGION)
        return _ddb
    if getattr(_local, "ddb", None) is None:
        _local.ddb = boto3.resource("dynamodb", region_name=config.REGION)
    return _local.ddb


def table(name: str):
    return ddb().Table(name)


def to_ddb(value: Any) -> Any:
    """Floats are not allowed in DynamoDB; convert recursively to Decimal."""
    if isinstance(value, float):
        return Decimal(str(round(value, 4)))
    if isinstance(value, dict):
        return {k: to_ddb(v) for k, v in value.items() if v is not None}
    if isinstance(value, list):
        return [to_ddb(v) for v in value]
    return value


def from_ddb(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, dict):
        return {k: from_ddb(v) for k, v in value.items()}
    if isinstance(value, list):
        return [from_ddb(v) for v in value]
    return value


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def today_ist() -> str:
    # Students live in India; a "day" is an IST day.
    return (datetime.now(timezone.utc) + timedelta(hours=5, minutes=30)).date().isoformat()


# ---------- Students ----------

def get_student(student_id: str) -> dict | None:
    item = table(config.STUDENTS_TABLE).get_item(Key={"student_id": student_id}).get("Item")
    return from_ddb(item) if item else None


ADJECTIVES = ["Quiet", "Gentle", "Bright", "Calm", "Brave", "Kind", "Steady", "Soft", "Warm", "Clever", "Patient", "Hopeful"]
ANIMALS = ["Falcon", "Otter", "Maple", "Heron", "Panda", "Sparrow", "Koala", "Robin", "Lynx", "Willow", "Dolphin", "Finch"]


def random_alias() -> str:
    import random

    return f"{random.choice(ADJECTIVES)} {random.choice(ANIMALS)}"


def ensure_student(student_id: str, claims: dict) -> dict:
    student = get_student(student_id)
    if student:
        return student
    student = {
        "student_id": student_id,
        "institution_id": claims.get("custom:institution") or config.DEFAULT_INSTITUTION,
        # Anonymous by default: everyone (counsellors included) sees an alias until the student shares more.
        "name": claims.get("given_name") or random_alias(),
        "alias": True,
        # Kept for crisis contact and opted-in reminders only; never shown on routine counsellor screens.
        "email": claims.get("email", ""),
        "consent": None,
        "summary": "",
        "created_at": now_iso(),
    }
    table(config.STUDENTS_TABLE).put_item(Item=to_ddb(student))
    return student


def update_student(student_id: str, **fields) -> None:
    names = {f"#{k}": k for k in fields}
    values = {f":{k}": to_ddb(v) for k, v in fields.items()}
    expr = "SET " + ", ".join(f"#{k} = :{k}" for k in fields)
    table(config.STUDENTS_TABLE).update_item(
        Key={"student_id": student_id},
        UpdateExpression=expr,
        ExpressionAttributeNames=names,
        ExpressionAttributeValues=values,
    )


def students_in_institution(institution_id: str) -> list[dict]:
    # Small tables in a hackathon: a filtered scan is fine. Production: GSI on institution_id.
    items, kwargs = [], {}
    t = table(config.STUDENTS_TABLE)
    while True:
        resp = t.scan(**kwargs)
        items += [from_ddb(i) for i in resp.get("Items", []) if i.get("institution_id") == institution_id]
        if "LastEvaluatedKey" not in resp:
            return items
        kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]


# ---------- Check-ins (one feature row per student per day) ----------

def put_checkin(student_id: str, date: str, row: dict) -> dict:
    item = {"student_id": student_id, "date": date, **row, "updated_at": now_iso()}
    table(config.CHECKINS_TABLE).put_item(Item=to_ddb(item))
    return item


def get_checkin(student_id: str, date: str) -> dict | None:
    item = table(config.CHECKINS_TABLE).get_item(Key={"student_id": student_id, "date": date}).get("Item")
    return from_ddb(item) if item else None


def checkins_since(student_id: str, since_date: str) -> list[dict]:
    resp = table(config.CHECKINS_TABLE).query(
        KeyConditionExpression=Key("student_id").eq(student_id) & Key("date").gte(since_date)
    )
    return [from_ddb(i) for i in resp.get("Items", [])]


def merge_text_features(student_id: str, date: str, features: dict) -> None:
    """Add chat-derived features to today's row without overwriting check-in values."""
    row = get_checkin(student_id, date) or {}
    chat = row.get("chat_features", [])
    chat.append(features)
    table(config.CHECKINS_TABLE).update_item(
        Key={"student_id": student_id, "date": date},
        UpdateExpression="SET chat_features = :c, updated_at = :u",
        ExpressionAttributeValues={":c": to_ddb(chat[-20:]), ":u": now_iso()},
    )


# ---------- Messages ----------

def put_message(student_id: str, role: str, text: str, meta: dict | None = None) -> None:
    ttl = int(time.time()) + config.MESSAGE_TTL_DAYS * 86400
    table(config.MESSAGES_TABLE).put_item(
        Item=to_ddb({"student_id": student_id, "ts": now_iso(), "role": role, "text": text,
                     "meta": meta or {}, "ttl": ttl})
    )


def recent_messages(student_id: str, limit: int) -> list[dict]:
    resp = table(config.MESSAGES_TABLE).query(
        KeyConditionExpression=Key("student_id").eq(student_id),
        ScanIndexForward=False,
        Limit=limit,
    )
    return list(reversed([from_ddb(i) for i in resp.get("Items", [])]))


def count_messages(student_id: str) -> int:
    resp = table(config.MESSAGES_TABLE).query(
        KeyConditionExpression=Key("student_id").eq(student_id), Select="COUNT"
    )
    return resp.get("Count", 0)


# ---------- Flags and alerts ----------

TIER_RANK = {"imminent": 4, "high": 3, "elevated": 2, "watch": 1}


def put_flag(institution_id: str, flag: dict) -> dict:
    created = now_iso()
    flag_id = f"{created}#{uuid.uuid4().hex[:8]}"
    item = {"institution_id": institution_id, "flag_id": flag_id, "status": "open",
            "created_at": created, **flag}
    table(config.FLAGS_TABLE).put_item(Item=to_ddb(item))
    return item


def list_flags(institution_id: str) -> list[dict]:
    resp = table(config.FLAGS_TABLE).query(KeyConditionExpression=Key("institution_id").eq(institution_id))
    return [from_ddb(i) for i in resp.get("Items", [])]


def update_flag(institution_id: str, flag_id: str, **fields) -> None:
    names = {f"#{k}": k for k in fields}
    values = {f":{k}": to_ddb(v) for k, v in fields.items()}
    table(config.FLAGS_TABLE).update_item(
        Key={"institution_id": institution_id, "flag_id": flag_id},
        UpdateExpression="SET " + ", ".join(f"#{k} = :{k}" for k in fields),
        ExpressionAttributeNames=names,
        ExpressionAttributeValues=values,
        ConditionExpression="attribute_exists(flag_id)",
    )


def open_trend_flags(institution_id: str, student_id: str) -> list[dict]:
    return [f for f in list_flags(institution_id)
            if f.get("student_id") == student_id and f.get("kind") == "trend" and f.get("status") == "open"]


# ---------- Erasure (student's right to delete) ----------

def erase_student(student_id: str, institution_id: str) -> dict:
    """Delete a student's check-ins, messages, flags and profile. The audit log keeps only the
    fact that an erasure happened (no content), as a record of compliance."""
    counts = {"checkins": 0, "messages": 0, "flags": 0}
    for name, key, sk in ((config.CHECKINS_TABLE, "checkins", "date"), (config.MESSAGES_TABLE, "messages", "ts")):
        t = table(name)
        kwargs: dict = {"KeyConditionExpression": Key("student_id").eq(student_id),
                        "ProjectionExpression": "#sk", "ExpressionAttributeNames": {"#sk": sk}}
        while True:
            resp = t.query(**kwargs)
            with t.batch_writer() as b:
                for item in resp.get("Items", []):
                    b.delete_item(Key={"student_id": student_id, sk: item[sk]})
                    counts[key] += 1
            if "LastEvaluatedKey" not in resp:
                break
            kwargs["ExclusiveStartKey"] = resp["LastEvaluatedKey"]
    for f in list_flags(institution_id):
        if f.get("student_id") == student_id:
            table(config.FLAGS_TABLE).delete_item(Key={"institution_id": institution_id, "flag_id": f["flag_id"]})
            counts["flags"] += 1
    table(config.STUDENTS_TABLE).delete_item(Key={"student_id": student_id})
    return counts


# ---------- Audit (append-only) ----------

def audit(action: str, actor: str, subject: str, detail: dict | None = None) -> None:
    table(config.AUDIT_TABLE).put_item(
        Item=to_ddb({"audit_id": f"{now_iso()}#{uuid.uuid4().hex[:8]}", "action": action,
                     "actor": actor, "subject": subject, "detail": detail or {}}),
        ConditionExpression="attribute_not_exists(audit_id)",
    )
