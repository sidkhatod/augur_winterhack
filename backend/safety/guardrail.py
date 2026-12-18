"""Amazon Bedrock Guardrails via ApplyGuardrail, independent of which model generated the text."""
from __future__ import annotations

import boto3

from shared import config

_client = None


def _bedrock():
    global _client
    if _client is None:
        _client = boto3.client("bedrock-runtime", region_name=config.REGION)
    return _client


def enabled() -> bool:
    return bool(config.GUARDRAIL_ID)


def check(text: str, source: str) -> dict:
    """source is "INPUT" (student message) or "OUTPUT" (companion reply).

    Returns {"intervened": bool, "categories": [...]} and never raises when disabled.
    """
    if not enabled():
        return {"intervened": False, "categories": [], "skipped": True}
    resp = _bedrock().apply_guardrail(
        guardrailIdentifier=config.GUARDRAIL_ID,
        guardrailVersion=config.GUARDRAIL_VERSION,
        source=source,
        content=[{"text": {"text": text}}],
    )
    categories: list[str] = []
    for a in resp.get("assessments", []):
        for t in a.get("topicPolicy", {}).get("topics", []):
            categories.append(f"topic:{t.get('name')}")
        for f in a.get("contentPolicy", {}).get("filters", []):
            categories.append(f"content:{f.get('type')}")
    return {"intervened": resp.get("action") == "GUARDRAIL_INTERVENED", "categories": categories}
