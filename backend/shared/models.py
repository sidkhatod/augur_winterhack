"""Pydantic models shared by every Lambda: the API contract in code form."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

RiskLevel = Literal[0, 1, 2, 3]
Intent = Literal["venting", "technique", "info", "human", "other"]

EMOTIONS = [
    "sadness", "anxiety", "anger", "loneliness", "hopelessness", "guilt", "shame",
    "frustration", "overwhelm", "numbness", "calm", "hope", "joy", "gratitude",
]
DISTORTIONS = [
    "catastrophising", "all_or_nothing", "mind_reading", "overgeneralising",
    "should_statements", "personalisation", "labelling", "emotional_reasoning",
]
TOPICS = [
    "exams", "academics", "placements", "family", "relationships", "friends",
    "hostel", "sleep", "health", "money", "future", "self_worth", "other",
]


class CheckIn(BaseModel):
    """Tier 1 daily check-in. Tier 2 fields are optional so old rows stay valid."""

    mood: int = Field(ge=1, le=10)
    sleep_hours: float = Field(ge=0, le=16)
    stress: int = Field(ge=1, le=10)
    social_contact: int = Field(ge=0, le=3, description="0 none, 1 little, 2 some, 3 plenty")
    journal: str | None = Field(default=None, max_length=2000)
    # Tier 2
    energy: int | None = Field(default=None, ge=1, le=10)
    academic_load: int | None = Field(default=None, ge=1, le=10)
    motivation: int | None = Field(default=None, ge=1, le=10)
    # v2 check-in chips (emotions, sleep, study, social, health). Emotion chips feed insights directly.
    tags: list[str] = Field(default_factory=list, max_length=40)

    @field_validator("tags")
    @classmethod
    def _short_tags(cls, v: list[str]) -> list[str]:
        return [t.strip()[:30] for t in v if t and t.strip()][:40]


class TextFeatures(BaseModel):
    emotions: list[str] = []
    intensity: int = Field(default=1, ge=1, le=5)
    distortions: list[str] = []
    topics: list[str] = []
    risk_language: bool = False


class SafetyVerdict(BaseModel):
    risk_level: int = Field(ge=0, le=3)
    intent: Intent = "other"
    reason: str = ""
    source: str = "classifier"  # classifier | lexicon | failsafe | guardrail


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class ChatResponse(BaseModel):
    reply: str
    crisis: bool = False
    risk_level: int = 0
    crisis_resources: list[dict] = []
    senses: list[str] = []            # feelings Augur noticed today (from Layer 1 labels), shown as a chip
    technique: dict | None = None     # {"id", "title", "minutes"} when the companion picked a technique


class ConsentUpdate(BaseModel):
    companion: bool = True
    trend_analysis: bool = True
    counsellor_flags: bool = True
    counsellor_excerpts: bool = False
    model_improvement: bool = False


class OutcomeUpdate(BaseModel):
    outcome: Literal["confirmed", "not_a_concern", "already_in_care",
                     # crisis alert outcomes (close the alert)
                     "safe_plan", "emergency_services", "hospital", "warden_checked"]
    note: str | None = Field(default=None, max_length=1000)
