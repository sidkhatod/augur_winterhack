"""A tiny OpenAI-compatible chat-completions server for end-to-end tests (streaming and non-streaming).

Behaviour is scripted from the request:
- tools include record_triage   -> returns a triage tool call (level from FakeOpenAI.triage_level)
- tools include record_features -> returns a features tool call
- tools include record_soap     -> returns a SOAP tool call
- agent tools present, no tool result yet -> calls search_cbt_library
- agent tools present, after a tool result -> final text reply
- no tools -> plain text
Every request body is recorded in FakeOpenAI.requests.
"""
from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class FakeOpenAI:
    def __init__(self):
        self.requests: list[dict] = []
        self.triage_level = 0
        self.reject_named_tool_choice = False
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), self._handler())
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}/v1"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()

    # ---- scripted model ----
    def _decide(self, body: dict) -> dict:
        names = [t["function"]["name"] for t in body.get("tools") or []]
        msgs = body.get("messages", [])
        if "record_triage" in names:
            return {"tool": ("record_triage", {"risk_level": self.triage_level, "intent": "technique",
                                               "reason": "Exam stress, asks for help."})}
        if "record_features" in names:
            return {"tool": ("record_features", {"emotions": ["anxiety"], "intensity": 3, "distortions":
                                                 ["catastrophising"], "topics": ["exams"], "risk_language": False})}
        if "record_soap" in names:
            return {"tool": ("record_soap", {"subjective": "s", "objective": "o", "assessment": "a", "plan": "p"})}
        if "search_cbt_library" in names:
            if not any(m.get("role") == "tool" for m in msgs):
                return {"tool": ("search_cbt_library", {"query": "catastrophising about exams"})}
            return {"text": "That sounds like a lot of pressure. Want to try decatastrophising together, one step at a time?"}
        return {"text": "Hello! You've got this."}

    def _handler(self):
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                fake.requests.append(body)
                if fake.reject_named_tool_choice and isinstance(body.get("tool_choice"), dict):
                    self.send_response(400)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(json.dumps({"error": {"message": "named tool_choice unsupported"}}).encode())
                    return
                d = fake._decide(body)
                if body.get("stream"):
                    self._stream(body, d)
                else:
                    self._json(body, d)

            def _json(self, body, d):
                if "tool" in d:
                    name, args = d["tool"]
                    msg = {"role": "assistant", "content": None, "tool_calls": [
                        {"id": "call_1", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
                    finish = "tool_calls"
                else:
                    msg, finish = {"role": "assistant", "content": d["text"]}, "stop"
                out = {"id": "c1", "object": "chat.completion", "created": 0, "model": body["model"],
                       "choices": [{"index": 0, "message": msg, "finish_reason": finish}],
                       "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}}
                data = json.dumps(out).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def _stream(self, body, d):
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.end_headers()

                def chunk(delta, finish=None):
                    c = {"id": "c1", "object": "chat.completion.chunk", "created": 0, "model": body["model"],
                         "choices": [{"index": 0, "delta": delta, "finish_reason": finish}]}
                    self.wfile.write(f"data: {json.dumps(c)}\n\n".encode())

                chunk({"role": "assistant"})
                if "tool" in d:
                    name, args = d["tool"]
                    chunk({"tool_calls": [{"index": 0, "id": "call_1", "type": "function",
                                           "function": {"name": name, "arguments": ""}}]})
                    chunk({"tool_calls": [{"index": 0, "function": {"arguments": json.dumps(args)}}]})
                    chunk({}, "tool_calls")
                else:
                    for word in d["text"].split(" "):
                        chunk({"content": word + " "})
                    chunk({}, "stop")
                usage = {"id": "c1", "object": "chat.completion.chunk", "created": 0, "model": body["model"],
                         "choices": [], "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}}
                self.wfile.write(f"data: {json.dumps(usage)}\n\n".encode())
                self.wfile.write(b"data: [DONE]\n\n")

        return H
