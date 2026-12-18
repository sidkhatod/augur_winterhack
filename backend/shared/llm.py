"""One place that talks to the language model.

Default: Amazon Bedrock's native Converse API with normal SigV4 (IAM) signing.
Fallback: LLM_API=openai uses Bedrock's OpenAI-compatible endpoint with a short-lived bearer token.

Swapping models later means changing CHAT_MODEL_ID / FAST_MODEL_ID and, at most, this file.
"""
from __future__ import annotations

import json
import os
from typing import Any

import boto3
from botocore.config import Config

from . import config

LLM_API = os.environ.get("LLM_API", "converse")  # converse | openai
REASONING_EFFORT = os.environ.get("REASONING_EFFORT", "")  # e.g. "low"; empty = model default
_RUNTIME_BASE_URL = "https://bedrock-runtime.{region}.amazonaws.com/openai/v1"

_bedrock = None


class LLMError(Exception):
    pass


def _runtime():
    global _bedrock
    if _bedrock is None:
        _bedrock = boto3.client(
            "bedrock-runtime", region_name=config.REGION,
            config=Config(read_timeout=config.LLM_TIMEOUT_SECONDS + 10, retries={"max_attempts": 2}),
        )
    return _bedrock


def _extra_fields() -> dict:
    return {"additionalModelRequestFields": {"reasoning_effort": REASONING_EFFORT}} if REASONING_EFFORT else {}


def _text_of(resp: dict) -> str:
    parts = resp.get("output", {}).get("message", {}).get("content", [])
    return "".join(p.get("text", "") for p in parts).strip()


# ---------------- Converse (default) ----------------

def _converse_json(system: str, user: str, schema: dict, name: str, model_id: str) -> dict:
    tool = {"toolSpec": {"name": name, "description": f"Record the {name} result.",
                         "inputSchema": {"json": schema}}}
    base = dict(
        modelId=model_id,
        system=[{"text": system}],
        messages=[{"role": "user", "content": [{"text": user}]}],
        **_extra_fields(),
    )
    try:
        resp = _runtime().converse(**base, toolConfig={"tools": [tool], "toolChoice": {"tool": {"name": name}}})
    except _runtime().exceptions.ValidationException:
        # Some models only accept toolChoice "any"; with a single tool that is equivalent.
        resp = _runtime().converse(**base, toolConfig={"tools": [tool], "toolChoice": {"any": {}}})
    for part in resp.get("output", {}).get("message", {}).get("content", []):
        if "toolUse" in part:
            return part["toolUse"].get("input") or {}
    # Last resort: the model answered in text; try to parse JSON out of it.
    text = _text_of(resp)
    try:
        return json.loads(text[text.index("{"): text.rindex("}") + 1])
    except ValueError as e:
        raise LLMError("model returned no tool call") from e


def _converse_text(system: str, messages: list[dict[str, Any]], model_id: str) -> str:
    msgs = [{"role": m["role"], "content": [{"text": m["content"]}]} for m in messages]
    resp = _runtime().converse(modelId=model_id, system=[{"text": system}], messages=msgs, **_extra_fields())
    return _text_of(resp)


# ---------------- OpenAI-compatible endpoint (fallback) ----------------

def _openai_client():
    from aws_bedrock_token_generator import provide_token
    from openai import OpenAI

    return OpenAI(base_url=_RUNTIME_BASE_URL.format(region=config.REGION),
                  api_key=provide_token(region=config.REGION),
                  timeout=config.LLM_TIMEOUT_SECONDS, max_retries=1)


def _openai_extra() -> dict:
    return {"reasoning_effort": REASONING_EFFORT} if REASONING_EFFORT else {}


def _openai_json(system, user, schema, name, model_id):
    resp = _openai_client().chat.completions.create(
        model=model_id,
        messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
        tools=[{"type": "function", "function": {"name": name, "parameters": schema}}],
        tool_choice={"type": "function", "function": {"name": name}},
        **_openai_extra(),
    )
    calls = resp.choices[0].message.tool_calls or []
    if not calls:
        raise LLMError("model returned no tool call")
    return json.loads(calls[0].function.arguments)


def _openai_text(system, messages, model_id):
    resp = _openai_client().chat.completions.create(
        model=model_id, messages=[{"role": "system", "content": system}, *messages], **_openai_extra())
    return (resp.choices[0].message.content or "").strip()


# ---------------- Public API ----------------

def chat_json(system: str, user: str, schema: dict, name: str, model_id: str | None = None) -> dict:
    """Ask the model to fill one tool's input; returns it as a dict."""
    model_id = model_id or config.FAST_MODEL_ID
    if LLM_API == "openai":
        return _openai_json(system, user, schema, name, model_id)
    return _converse_json(system, user, schema, name, model_id)


def chat_text(system: str, messages: list[dict[str, Any]], model_id: str | None = None) -> str:
    model_id = model_id or config.CHAT_MODEL_ID
    if LLM_API == "openai":
        return _openai_text(system, messages, model_id)
    return _converse_text(system, messages, model_id)


def strands_model(temperature: float | None = None):
    """The companion's model for Strands."""
    if LLM_API == "openai":
        from strands.models.openai import OpenAIModel

        params: dict[str, Any] = {**_openai_extra()}
        if temperature is not None:
            params["temperature"] = temperature
        return OpenAIModel(bedrock_mantle_config={"endpoint": "bedrock-runtime", "region": config.REGION},
                           model_id=config.CHAT_MODEL_ID, params=params or None)

    from strands.models import BedrockModel

    # streaming off: plain Converse is the call the model card lists as supported
    kwargs: dict[str, Any] = {"model_id": config.CHAT_MODEL_ID, "region_name": config.REGION, "streaming": False}
    if temperature is not None:
        kwargs["temperature"] = temperature
    if REASONING_EFFORT:
        kwargs["additional_request_fields"] = {"reasoning_effort": REASONING_EFFORT}
    return BedrockModel(**kwargs)
