"""SQLite data access models for Smash Cars Arena scores and game statistics."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from .database import get_connection


class ScoreRepository:
    """Encapsulates parameterized SQLite CRUD and aggregation queries for scores."""

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path

    def create_score(
        self,
        player_name: str,
        score: int,
        eliminations: int,
        victory: bool,
    ) -> dict:
        created_at = datetime.now(timezone.utc).isoformat()
        with get_connection(self.db_path) as conn:
            cursor = conn.execute(
                """
                INSERT INTO scores (player_name, score, eliminations, victory, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (player_name, score, eliminations, 1 if victory else 0, created_at),
            )
            conn.commit()
            row_id = cursor.lastrowid
            row = conn.execute(
                "SELECT id, player_name, score, eliminations, victory, created_at FROM scores WHERE id = ?",
                (row_id,),
            ).fetchone()
        return self._row_to_dict(row)

    def list_top_scores(self, limit: int = 10) -> list[dict]:
        with get_connection(self.db_path) as conn:
            rows = conn.execute(
                """
                SELECT id, player_name, score, eliminations, victory, created_at
                FROM scores
                ORDER BY score DESC, eliminations DESC, id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [self._row_to_dict(r) for r in rows]

    def get_stats(self) -> dict:
        with get_connection(self.db_path) as conn:
            row = conn.execute(
                """
                SELECT
                    COUNT(*) AS total_matches,
                    COALESCE(SUM(victory), 0) AS total_victories,
                    COALESCE(MAX(score), 0) AS highest_score,
                    COALESCE(SUM(eliminations), 0) AS total_eliminations,
                    COALESCE(AVG(score), 0.0) AS average_score
                FROM scores
                """
            ).fetchone()
        return {
            "total_matches": int(row["total_matches"]),
            "total_victories": int(row["total_victories"]),
            "highest_score": int(row["highest_score"]),
            "total_eliminations": int(row["total_eliminations"]),
            "average_score": round(float(row["average_score"]), 2),
        }

    @staticmethod
    def _row_to_dict(row) -> dict:
        return {
            "id": int(row["id"]),
            "player_name": str(row["player_name"]),
            "score": int(row["score"]),
            "eliminations": int(row["eliminations"]),
            "victory": bool(row["victory"]),
            "created_at": str(row["created_at"]),
        }
