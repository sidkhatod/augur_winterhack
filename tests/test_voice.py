import base64
import json

from conftest import api_event


class FakeStream:
    def read(self):
        return b"ID3fake-mp3"


def test_speak_detects_hindi_and_falls_back_to_standard_voice(monkeypatch):
    from voice import handler

    calls = []

    class FakePolly:
        def synthesize_speech(self, **kw):
            calls.append((kw["Engine"], kw["VoiceId"], kw["LanguageCode"]))
            if kw["Engine"] == "neural":
                raise RuntimeError("neural not available")
            return {"AudioStream": FakeStream()}

    monkeypatch.setattr(handler, "_client", lambda: FakePolly())
    r = handler.lambda_handler(api_event("POST /speak", body={"text": "आप अकेले नहीं हैं"}), None)
    body = json.loads(r["body"])
    assert r["statusCode"] == 200 and body["lang"] == "hi"
    assert base64.b64decode(body["audio_base64"]) == b"ID3fake-mp3"
    assert calls == [("neural", "Kajal", "hi-IN"), ("standard", "Aditi", "hi-IN")]


def test_speak_rejects_empty_and_long_text():
    from voice import handler

    assert handler.lambda_handler(api_event("POST /speak", body={"text": ""}), None)["statusCode"] == 400
    assert handler.lambda_handler(api_event("POST /speak", body={"text": "a" * 1501}), None)["statusCode"] == 400
