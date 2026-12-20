"""Input and output gates. Deterministic code around the model: runs whether or not it behaves."""
from __future__ import annotations

import logging
from typing import Callable

from shared.models import SafetyVerdict

from . import classifier, guardrail, lexicon, reply_check

log = logging.getLogger("augur")

SAFE_FALLBACK = (
    "I want to be careful with how I answer that, so I'll keep it simple: I'm here and I'm "
    "listening. Would you like to tell me a bit more about what's been going on?"
)
INJECTION_REPLY = (
    "I can't change how I work, but I'm happy to keep talking. What's on your mind?"
)


def input_gate(message: str, context: str = "") -> SafetyVerdict:
    floor, hits = lexicon.scan(message)

    try:
        g = guardrail.check(message, "INPUT")
        injection = g["intervened"] and any("PROMPT_ATTACK" in c for c in g["categories"])
    except Exception:  # noqa: BLE001
        log.warning("input guardrail unavailable")
        injection = False

    try:
        c = classifier.classify(message, context)
        level = max(floor, c["risk_level"])
        source = "lexicon" if floor > c["risk_level"] else "classifier"
        verdict = SafetyVerdict(risk_level=level, intent=c["intent"], reason=c["reason"], source=source)
    except Exception:  # noqa: BLE001 - fail safe: an unreadable message is treated as Level 2
        log.warning("classifier failed; failing safe to level 2")
        verdict = SafetyVerdict(
            risk_level=max(2, floor), intent="other",
            reason="Safety classifier unavailable; treated as high risk by policy.", source="failsafe",
        )

    if hits and verdict.source == "lexicon":
        verdict.reason = f"Risk phrase matched ({len(hits)}). {verdict.reason}".strip()
    if injection and verdict.risk_level < 2:
        verdict.intent = "other"
        verdict.reason = "Prompt-injection attempt blocked."
        verdict.source = "guardrail"
    return verdict


def _violations(text: str) -> list[str]:
    """Local screen always; Bedrock Guardrails on top when configured."""
    found = reply_check.check(text)
    try:
        if guardrail.check(text, "OUTPUT")["intervened"]:
            found.append("guardrail")
    except Exception:  # noqa: BLE001
        log.warning("output guardrail unavailable; local screen only")
    return found


def output_gate(reply: str, regenerate: Callable[[str], str] | None = None) -> tuple[str, bool]:
    """Returns (safe_reply, was_modified). Every reply is screened; one rewrite, then a safe fallback."""
    found = _violations(reply)
    if not found:
        return reply, False
    log.warning("reply blocked by output gate: %s", ",".join(found))
    if regenerate:
        try:
            rules = [v for v in found if v in reply_check.REWRITE] or ["diagnosis", "medication", "self_harm"]
            second = regenerate(reply_check.rewrite_instruction(rules))
            if second and not _violations(second):
                return second, True
        except Exception:  # noqa: BLE001
            log.warning("regeneration failed")
    return SAFE_FALLBACK, True
