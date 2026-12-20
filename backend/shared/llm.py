"""One place that talks to the language model.

LLM_API selects the route:
  hf             - Hugging Face Inference Providers, OpenAI-compatible router (default; key in LLM_API_KEY)
  converse       - Amazon Bedrock Converse API with IAM signing
  bedrock_openai - Bedrock's OpenAI-compatible endpoint with a short-lived bearer token

Swapping models or providers means changing env vars (CHAT_MODEL_ID, FAST_MODEL_ID, LLM_API,
LLM_BASE_URL) and, at most, this file.
"""
from __future__ import annotations

import json
import logging
import os
from typing import Any

from . import config

log = logging.getLogger("augur")

LLM_API = os.environ.get("LLM_API", "hf")
REASONING_EFFORT = os.environ.get("REASONING_EFFORT", "")
LLM_BASE_URL = os.environ.get("LLM_BASE_URL", "https://router.huggingface.co/v1")
_BEDROCK_OPENAI_URL = "https://bedrock-runtime.{region}.amazonaws.com/openai/v1"

_bedrock = None


class LLMError(Exception):
    pass


_cached_key: str | None = None


def _api_key() -> str:
    """Key from the environment (local runs) or an SSM SecureString (Lambda), cached per container."""
    global _cached_key
    key = os.environ.get("LLM_API_KEY") or os.environ.get("HF_TOKEN")
    if key:
        return key
    if _cached_key:
        return _cached_key
    name = os.environ.get("LLM_API_KEY_PARAM")
    if name:
        import boto3

        _cached_key = boto3.client("ssm", region_name=config.REGION).get_parameter(
            Name=name, WithDecryption=True)["Parameter"]["Value"]
        return _cached_key
    raise LLMError("no model API key: set HF_TOKEN locally or LLM_API_KEY_PARAM in Lambda")


# ---------------- OpenAI-compatible routes (hf, bedrock_openai) ----------------

def _openai_client():
    from openai import OpenAI

    if LLM_API == "bedrock_openai":
        from aws_bedrock_token_generator import provide_token

        return OpenAI(base_url=_BEDROCK_OPENAI_URL.format(region=config.REGION),
                      api_key=provide_token(region=config.REGION),
                      timeout=config.LLM_TIMEOUT_SECONDS, max_retries=1)
    return OpenAI(base_url=LLM_BASE_URL, api_key=_api_key(),
                  timeout=config.LLM_TIMEOUT_SECONDS, max_retries=config.LLM_MAX_RETRIES)


def _openai_extra() -> dict:
    return {"reasoning_effort": REASONING_EFFORT} if REASONING_EFFORT else {}


def _parse_json_text(text: str) -> dict:
    text = text or ""
    try:
        return json.loads(text[text.index("{"): text.rindex("}") + 1])
    except ValueError as e:
        raise LLMError("model returned no JSON") from e


def _openai_json(system, user, schema, name, model_id):
    from openai import BadRequestError

    client = _openai_client()
    tools = [{"type": "function", "function": {"name": name, "description": f"Record the {name} result.",
                                               "parameters": schema}}]
    msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    # Providers differ in which tool_choice values they accept: try the strictest first.
    for choice in ({"type": "function", "function": {"name": name}}, "required", "auto"):
        try:
            resp = client.chat.completions.create(model=model_id, messages=msgs, tools=tools,
                                                  tool_choice=choice, **_openai_extra())
        except BadRequestError:
            continue
        msg = resp.choices[0].message
        if msg.tool_calls:
            return json.loads(msg.tool_calls[0].function.arguments or "{}")
        if msg.content and "{" in msg.content:
            return _parse_json_text(msg.content)
    # Last resort: plain JSON instruction, no tools.
    resp = client.chat.completions.create(
        model=model_id,
        messages=[{"role": "system", "content": system + "\n\nReply with ONLY a JSON object matching this schema:\n"
                   + json.dumps(schema)}, {"role": "user", "content": user}],
        **_openai_extra())
    return _parse_json_text(resp.choices[0].message.content)


def _openai_text(system, messages, model_id):
    resp = _openai_client().chat.completions.create(
        model=model_id, messages=[{"role": "system", "content": system}, *messages], **_openai_extra())
    return (resp.choices[0].message.content or "").strip()


# ---------------- Bedrock Converse ----------------

def _runtime():
    global _bedrock
    if _bedrock is None:
        import boto3
        from botocore.config import Config

        _bedrock = boto3.client("bedrock-runtime", region_name=config.REGION,
                                config=Config(read_timeout=config.LLM_TIMEOUT_SECONDS + 10,
                                              retries={"max_attempts": 2}))
    return _bedrock


def _converse_extra() -> dict:
    return {"additionalModelRequestFields": {"reasoning_effort": REASONING_EFFORT}} if REASONING_EFFORT else {}


def _converse_text_of(resp: dict) -> str:
    return "".join(p.get("text", "") for p in resp.get("output", {}).get("message", {}).get("content", [])).strip()


def _converse_json(system, user, schema, name, model_id):
    tool = {"toolSpec": {"name": name, "description": f"Record the {name} result.", "inputSchema": {"json": schema}}}
    base = dict(modelId=model_id, system=[{"text": system}],
                messages=[{"role": "user", "content": [{"text": user}]}], **_converse_extra())
    try:
        resp = _runtime().converse(**base, toolConfig={"tools": [tool], "toolChoice": {"tool": {"name": name}}})
    except _runtime().exceptions.ValidationException:
        resp = _runtime().converse(**base, toolConfig={"tools": [tool], "toolChoice": {"any": {}}})
    for part in resp.get("output", {}).get("message", {}).get("content", []):
        if "toolUse" in part:
            return part["toolUse"].get("input") or {}
    return _parse_json_text(_converse_text_of(resp))


def _converse_text(system, messages, model_id):
    msgs = [{"role": m["role"], "content": [{"text": m["content"]}]} for m in messages]
    return _converse_text_of(_runtime().converse(modelId=model_id, system=[{"text": system}],
                                                 messages=msgs, **_converse_extra()))


# ---------------- Public API ----------------

def chat_json(system: str, user: str, schema: dict, name: str, model_id: str | None = None) -> dict:
    """Ask the model to fill one tool's input; returns it as a dict."""
    model_id = model_id or config.FAST_MODEL_ID
    if LLM_API == "converse":
        return _converse_json(system, user, schema, name, model_id)
    return _openai_json(system, user, schema, name, model_id)


def chat_text(system: str, messages: list[dict[str, Any]], model_id: str | None = None) -> str:
    model_id = model_id or config.CHAT_MODEL_ID
    if LLM_API == "converse":
        return _converse_text(system, messages, model_id)
    return _openai_text(system, messages, model_id)


def strands_model(temperature: float | None = None):
    """The companion's model for Strands Agents."""
    if LLM_API == "converse":
        from strands.models import BedrockModel

        kwargs: dict[str, Any] = {"model_id": config.CHAT_MODEL_ID, "region_name": config.REGION, "streaming": False}
        if temperature is not None:
            kwargs["temperature"] = temperature
        if REASONING_EFFORT:
            kwargs["additional_request_fields"] = {"reasoning_effort": REASONING_EFFORT}
        return BedrockModel(**kwargs)

    from strands.models.openai import OpenAIModel

    params: dict[str, Any] = {**_openai_extra()}
    if temperature is not None:
        params["temperature"] = temperature
    if LLM_API == "bedrock_openai":
        return OpenAIModel(bedrock_mantle_config={"endpoint": "bedrock-runtime", "region": config.REGION},
                           model_id=config.CHAT_MODEL_ID, params=params or None)
    return OpenAIModel(client_args={"api_key": _api_key(), "base_url": LLM_BASE_URL,
                                    "timeout": config.LLM_TIMEOUT_SECONDS,
                                    "max_retries": config.LLM_MAX_RETRIES},
                       model_id=config.CHAT_MODEL_ID, params=params or None)
