"""Helpers for API Gateway HTTP API (payload v2) events: auth claims, JSON bodies, responses."""
from __future__ import annotations

import json
import logging
import uuid
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ValidationError

log = logging.getLogger("augur")
log.setLevel(logging.INFO)


class HttpError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def _default(o: Any):
    if isinstance(o, Decimal):
        return int(o) if o == o.to_integral_value() else float(o)
    if isinstance(o, BaseModel):
        return o.model_dump()
    if isinstance(o, set):
        return sorted(o)
    raise TypeError(f"not serialisable: {type(o)}")


def respond(status: int, body: Any) -> dict:
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=_default),
    }


def claims(event: dict) -> dict:
    """JWT claims from the HTTP API's Cognito authorizer."""
    return (
        event.get("requestContext", {})
        .get("authorizer", {})
        .get("jwt", {})
        .get("claims", {})
    ) or {}


def user_id(event: dict) -> str:
    sub = claims(event).get("sub")
    if not sub:
        raise HttpError(401, "not signed in")
    return sub


def groups(event: dict) -> set[str]:
    raw = claims(event).get("cognito:groups", "")
    if isinstance(raw, list):
        return set(raw)
    # HTTP API flattens list claims to "[a b]" or "a,b"
    raw = raw.strip("[]")
    return {g for g in raw.replace(",", " ").split() if g}


def institution_of(event: dict) -> str:
    from . import config

    return claims(event).get("custom:institution") or config.DEFAULT_INSTITUTION


def require_group(event: dict, group: str) -> None:
    if group not in groups(event):
        raise HttpError(403, f"requires the {group} group")


def parse(event: dict, model: type[BaseModel]) -> BaseModel:
    try:
        body = json.loads(event.get("body") or "{}")
        return model.model_validate(body)
    except (json.JSONDecodeError, ValidationError) as e:
        raise HttpError(400, f"invalid request: {e}") from e


def handle(fn):
    """Decorator: turns HttpError into a JSON response, logs failures without message text."""

    def wrapper(event, context):
        request_id = getattr(context, "aws_request_id", str(uuid.uuid4()))
        try:
            return fn(event, context)
        except HttpError as e:
            log.info(json.dumps({"request_id": request_id, "status": e.status, "error": e.message}))
            return respond(e.status, {"error": e.message})
        except Exception as e:  # noqa: BLE001
            log.exception(json.dumps({"request_id": request_id, "status": 500, "error": type(e).__name__}))
            return respond(500, {"error": "internal error", "request_id": request_id})

    wrapper.__name__ = fn.__name__
    return wrapper
