"""One place that talks to the language model.

The chosen model (an OpenAI model on Bedrock, via a cross-Region inference profile) is served
on Bedrock's OpenAI-compatible endpoint: https://bedrock-runtime.{region}.amazonaws.com/openai/v1.
Auth is a short-lived Bedrock bearer token minted locally from the Lambda role's credentials.

Swapping models later means changing CHAT_MODEL_ID / FAST_MODEL_ID and, at most, this file.
"""
from __future__ import annotations

import json
import os
from typing import Any

from . import config

_RUNTIME_BASE_URL = "https://bedrock-runtime.{region}.amazonaws.com/openai/v1"
REASONING_EFFORT = os.environ.get("REASONING_EFFORT", "low")  # set "" to omit the parameter


class LLMError(Exception):
    pass


def _client():
    from aws_bedrock_token_generator import provide_token
    from openai import OpenAI

    return OpenAI(
        base_url=_RUNTIME_BASE_URL.format(region=config.REGION),
        api_key=provide_token(region=config.REGION),  # minted locally, no network call
        timeout=config.LLM_TIMEOUT_SECONDS,
        max_retries=1,
    )


def _extra() -> dict:
    return {"reasoning_effort": REASONING_EFFORT} if REASONING_EFFORT else {}


def chat_json(system: str, user: str, schema: dict, name: str, model_id: str | None = None) -> dict:
    """Ask the model to fill one function's arguments; returns them as a dict.

    Forcing a single tool call is the most reliable way to get JSON that matches a schema.
    """
    resp = _client().chat.completions.create(
        model=model_id or config.FAST_MODEL_ID,
        messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
        tools=[{"type": "function", "function": {"name": name, "parameters": schema}}],
        tool_choice={"type": "function", "function": {"name": name}},
        **_extra(),
    )
    calls = resp.choices[0].message.tool_calls or []
    if not calls:
        raise LLMError("model returned no tool call")
    try:
        return json.loads(calls[0].function.arguments)
    except json.JSONDecodeError as e:
        raise LLMError("model returned invalid JSON") from e


def chat_text(system: str, messages: list[dict[str, Any]], model_id: str | None = None) -> str:
    resp = _client().chat.completions.create(
        model=model_id or config.CHAT_MODEL_ID,
        messages=[{"role": "system", "content": system}, *messages],
        **_extra(),
    )
    return (resp.choices[0].message.content or "").strip()


def strands_model(temperature: float | None = None):
    """Strands model routed to Bedrock's OpenAI-compatible runtime endpoint."""
    from strands.models.openai import OpenAIModel

    params: dict[str, Any] = {**_extra()}
    if temperature is not None:
        params["temperature"] = temperature
    return OpenAIModel(
        bedrock_mantle_config={"endpoint": "bedrock-runtime", "region": config.REGION},
        model_id=config.CHAT_MODEL_ID,
        params=params or None,
    )
