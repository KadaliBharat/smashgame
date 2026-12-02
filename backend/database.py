"""SQLite database connection and schema management for Smash Cars Arena."""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "smash_cars_arena.db"


def get_db_path() -> Path:
    """Resolve the SQLite database file path from environment or default."""
    env_path = os.getenv("SMASH_CARS_DB_PATH")
    return Path(env_path) if env_path else DEFAULT_DB_PATH


def init_db(db_path: Path | None = None) -> None:
    """Initialize SQLite tables and indexes idempotently."""
    target = db_path or get_db_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(target) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS scores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_name TEXT NOT NULL,
                score INTEGER NOT NULL CHECK(score >= 0),
                eliminations INTEGER NOT NULL CHECK(eliminations >= 0),
                victory INTEGER NOT NULL CHECK(victory IN (0, 1)),
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_scores_rank ON scores (score DESC, eliminations DESC, id DESC)"
        )
        conn.commit()


@contextmanager
def get_connection(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    """Yield a row-factory-enabled SQLite connection with automatic cleanup."""
    target = db_path or get_db_path()
    conn = sqlite3.connect(target)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()
