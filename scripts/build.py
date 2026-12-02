"""
Production build automation script for Smash Cars Arena.
Generates 3D assets if needed, installs frontend dependencies, runs lint & tests,
and builds the Vite production bundle into frontend/dist/.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"


def run_step(cmd: list[str], cwd: Path) -> None:
    print(f"\n>>> Running ({cwd.name}): {' '.join(cmd)}")
    subprocess.run(cmd, cwd=cwd, check=True)


def main() -> None:
    npm_cmd = shutil.which("npm")
    if not npm_cmd:
        raise SystemExit(
            "Error: 'npm' was not found in PATH. Install Node.js 20+ before running build.py."
        )

    # Ensure 3D GLB/PNG/SVG assets exist
    models_dir = FRONTEND_DIR / "public" / "models"
    if not (models_dir / "kart_chassis.glb").exists():
        run_step([sys.executable, str(ROOT_DIR / "scripts" / "generate_assets.py")], ROOT_DIR)

    lockfile = FRONTEND_DIR / "package-lock.json"
    install_cmd = [npm_cmd, "ci"] if lockfile.exists() else [npm_cmd, "install"]
    run_step(install_cmd, FRONTEND_DIR)
    run_step([npm_cmd, "run", "lint"], FRONTEND_DIR)
    run_step([npm_cmd, "test"], FRONTEND_DIR)
    run_step([npm_cmd, "run", "build"], FRONTEND_DIR)

    dist_index = FRONTEND_DIR / "dist" / "index.html"
    if not dist_index.exists():
        raise SystemExit(f"Build error: expected {dist_index} was not created.")

    print(f"\nProduction build complete: {FRONTEND_DIR / 'dist'}")


if __name__ == "__main__":
    main()
