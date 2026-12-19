"""POST /speak: read a companion reply aloud with Amazon Polly (Indian English or Hindi voice).

Speech-to-text happens in the browser (Web Speech API), so no audio of the student is uploaded or stored.
"""
from __future__ import annotations

import base64
import logging
import re

import boto3
from pydantic import BaseModel, Field

from shared import config
from shared.http import HttpError, handle, parse, respond, user_id

log = logging.getLogger("augur")
_polly = None
_DEVANAGARI = re.compile(r"[\u0900-\u097F]")


class SpeakRequest(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    lang: str | None = None  # "en" | "hi"; detected from the script if absent


def _client():
    global _polly
    if _polly is None:
        _polly = boto3.client("polly", region_name=config.REGION)
    return _polly


def synthesize(text: str, lang: str) -> bytes:
    code = "hi-IN" if lang == "hi" else "en-IN"
    attempts = [("neural", "Kajal"), ("standard", "Aditi")]  # Aditi: standard voice, en-IN and hi-IN
    last: Exception | None = None
    for engine, voice in attempts:
        try:
            resp = _client().synthesize_speech(Text=text, OutputFormat="mp3", VoiceId=voice,
                                               Engine=engine, LanguageCode=code)
            return resp["AudioStream"].read()
        except Exception as e:  # noqa: BLE001 - try the next voice
            last = e
            log.warning("polly %s/%s failed: %s", engine, voice, type(e).__name__)
    raise HttpError(503, f"text-to-speech unavailable ({type(last).__name__})")


@handle
def lambda_handler(event, context):
    user_id(event)  # signed-in users only
    body: SpeakRequest = parse(event, SpeakRequest)
    lang = body.lang or ("hi" if _DEVANAGARI.search(body.text) else "en")
    audio = synthesize(body.text, lang)
    return respond(200, {"audio_base64": base64.b64encode(audio).decode(), "format": "mp3", "lang": lang})
