"""Run this FIRST from your laptop: proves the model profile, the endpoint and forced tool calls work.

    cd backend && LLM_API=hf HF_TOKEN=hf_... CHAT_MODEL_ID=openai/gpt-oss-120b:fastest python ../scripts/smoke_model.py
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "backend"))

from shared import config, llm  # noqa: E402

print(f"region={config.REGION} model={config.CHAT_MODEL_ID} api={llm.LLM_API} reasoning_effort={llm.REASONING_EFFORT!r}")

print("\n1) plain chat ...")
print("  ", llm.chat_text("Reply in one short sentence.", [{"role": "user", "content": "Say hello to a stressed student."}]))

print("\n2) forced tool call (JSON) ...")
print("  ", llm.chat_json(
    "Extract the fields.", "I slept 4 hours and feel anxious about my viva.",
    {"type": "object", "properties": {"sleep_hours": {"type": "number"}, "emotion": {"type": "string"}},
     "required": ["sleep_hours", "emotion"]}, "record"))

print("\n3) Strands agent with a tool ...")
from strands import Agent, tool  # noqa: E402


@tool
def add(a: int, b: int) -> int:
    """Add two numbers."""
    return a + b


agent = Agent(model=llm.strands_model(), tools=[add], callback_handler=None)
print("  ", str(agent("Use the add tool to add 19 and 23, then say the answer.")).strip())
print("\nAll three work: the backend can talk to the model.")
