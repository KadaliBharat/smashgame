"""FastAPI routes for score submission, leaderboard retrieval, and match statistics."""

from __future__ import annotations

from fastapi import APIRouter, Query, status

from ..models import ScoreRepository
from ..schemas import GameStatsResponse, ScoreCreate, ScoreListResponse, ScoreOut

router = APIRouter(prefix="/api", tags=["scores"])


@router.post(
    "/scores",
    response_model=ScoreOut,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a finished single-player match score",
)
def submit_score(payload: ScoreCreate) -> ScoreOut:
    repo = ScoreRepository()
    record = repo.create_score(
        player_name=payload.player_name,
        score=payload.score,
        eliminations=payload.eliminations,
        victory=payload.victory,
    )
    return ScoreOut(**record)


@router.get(
    "/scores",
    response_model=ScoreListResponse,
    summary="Retrieve top high scores",
)
def get_scores(limit: int = Query(default=10, ge=1, le=100)) -> ScoreListResponse:
    repo = ScoreRepository()
    records = repo.list_top_scores(limit=limit)
    return ScoreListResponse(scores=[ScoreOut(**r) for r in records])


@router.get(
    "/stats",
    response_model=GameStatsResponse,
    summary="Retrieve aggregate arena game statistics",
)
def get_game_stats() -> GameStatsResponse:
    repo = ScoreRepository()
    return GameStatsResponse(**repo.get_stats())
