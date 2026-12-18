"""Async worker: the chat Lambda hands each student message here so chat replies stay fast."""
from shared import db

from .extract import safe_extract


def lambda_handler(event, context):
    feats = safe_extract(event.get("text", ""))
    if feats:
        db.merge_text_features(event["student_id"], event["date"], feats)
    return {"ok": bool(feats)}
