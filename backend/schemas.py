"""Pydantic v2 request and response schemas for the Smash Cars Arena API."""

from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class ScoreCreate(BaseModel):
    player_name: str = Field(..., min_length=1, max_length=24, examples=["Racer"])
    score: int = Field(..., ge=0, le=1_000_000, examples=[650])
    eliminations: int = Field(..., ge=0, le=10_000, examples=[4])
    victory: bool = Field(default=False)

    @field_validator("player_name")
    @classmethod
    def strip_and_validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("player_name must not be empty or whitespace only")
        return cleaned


class ScoreOut(BaseModel):
    id: int
    player_name: str
    score: int
    eliminations: int
    victory: bool
    created_at: str


class ScoreListResponse(BaseModel):
    scores: list[ScoreOut]


class GameStatsResponse(BaseModel):
    total_matches: int
    total_victories: int
    highest_score: int
    total_eliminations: int
    average_score: float


class HealthResponse(BaseModel):
    status: str
    service: str
    database: str
