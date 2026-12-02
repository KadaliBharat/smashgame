"""
Local development runner launching Vite frontend and optional FastAPI backend together.

Usage:
    python scripts/dev.py
    python scripts/dev.py --frontend-only
"""

from __future__ import annotations

import argparse
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Smash Cars Arena locally.")
    parser.add_argument(
        "--frontend-only",
        action="store_true",
        help="Start only the Vite frontend server without FastAPI backend.",
    )
    args = parser.parse_args()

    npm_cmd = shutil.which("npm")
    if not npm_cmd:
        raise SystemExit("Error: 'npm' not found in PATH. Install Node.js 20+ first.")

    procs: list[subprocess.Popen] = []

    try:
        if not args.frontend_only:
            print("Starting FastAPI backend on http://127.0.0.1:8000 ...")
            backend_proc = subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "backend.main:app", "--reload", "--port", "8000"],
                cwd=ROOT_DIR,
            )
            procs.append(backend_proc)

        print("Starting Vite dev server on http://localhost:5173 ...")
        frontend_proc = subprocess.Popen([npm_cmd, "run", "dev"], cwd=FRONTEND_DIR)
        procs.append(frontend_proc)

        while all(p.poll() is None for p in procs):
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("\nShutting down dev servers...")
    finally:
        for proc in procs:
            if proc.poll() is None:
                proc.send_signal(signal.SIGTERM)
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()


if __name__ == "__main__":
    main()
