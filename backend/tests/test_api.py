"""Pytest integration suite for Smash Cars Arena FastAPI + SQLite backend."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.database import init_db
from backend.main import app


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "test_scores.db"
    monkeypatch.setenv("SMASH_CARS_DB_PATH", str(db_file))
    init_db(db_file)
    with TestClient(app) as test_client:
        yield test_client


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "smash-cars-arena-api",
        "database": "sqlite",
    }


def test_submit_and_retrieve_scores_sorted(client: TestClient) -> None:
    r1 = client.post(
        "/api/scores",
        json={"player_name": "  Alice  ", "score": 320, "eliminations": 2, "victory": False},
    )
    assert r1.status_code == 201
    assert r1.json()["player_name"] == "Alice"

    r2 = client.post(
        "/api/scores",
        json={"player_name": "Bob", "score": 890, "eliminations": 5, "victory": True},
    )
    assert r2.status_code == 201

    listing = client.get("/api/scores?limit=5")
    assert listing.status_code == 200
    scores = listing.json()["scores"]
    assert len(scores) == 2
    assert scores[0]["player_name"] == "Bob"
    assert scores[1]["player_name"] == "Alice"

    stats = client.get("/api/stats")
    assert stats.status_code == 200
    body = stats.json()
    assert body["total_matches"] == 2
    assert body["total_victories"] == 1
    assert body["highest_score"] == 890
    assert body["total_eliminations"] == 7


@pytest.mark.parametrize(
    "payload",
    [
        {"player_name": "   ", "score": 100, "eliminations": 1, "victory": True},
        {"player_name": "Valid", "score": -10, "eliminations": 1, "victory": False},
        {"player_name": "Valid", "score": 100, "eliminations": -1, "victory": False},
        {"player_name": "X" * 30, "score": 100, "eliminations": 1, "victory": True},
    ],
)
def test_invalid_score_payloads_rejected(client: TestClient, payload: dict) -> None:
    response = client.post("/api/scores", json=payload)
    assert response.status_code == 422


def test_invalid_limit_query_rejected(client: TestClient) -> None:
    response = client.get("/api/scores?limit=500")
    assert response.status_code == 422
