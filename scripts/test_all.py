"""
Unified test runner executing frontend lint/unit tests, backend pytest suite,
and static configuration checks.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT_DIR / "frontend"


def main() -> None:
    npm_cmd = shutil.which("npm")
    if npm_cmd:
        print("Running frontend ESLint & Vitest suite...")
        subprocess.run([npm_cmd, "run", "lint"], cwd=FRONTEND_DIR, check=True)
        subprocess.run([npm_cmd, "test"], cwd=FRONTEND_DIR, check=True)
    else:
        print("Skipping frontend npm tests (npm not installed on host).")

    print("\nRunning Python syntax compilation check...")
    py_files = list((ROOT_DIR / "backend").rglob("*.py")) + list((ROOT_DIR / "scripts").rglob("*.py"))
    for py_file in py_files:
        subprocess.run([sys.executable, "-m", "py_compile", str(py_file)], check=True)
    print(f"Verified syntax for {len(py_files)} Python files.")

    try:
        import pytest  # noqa: F401
        print("\nRunning backend pytest suite...")
        subprocess.run([sys.executable, "-m", "pytest", "backend/tests", "-v"], cwd=ROOT_DIR, check=True)
    except ImportError:
        print("Skipping pytest (install backend/requirements.txt to run API tests).")

    terraform_cmd = shutil.which("terraform")
    tf_dir = ROOT_DIR / "infrastructure" / "terraform"
    if terraform_cmd and tf_dir.exists():
        print("\nChecking Terraform formatting...")
        subprocess.run(
            [terraform_cmd, "fmt", "-check", "-recursive"],
            cwd=tf_dir,
            check=True,
        )

    print("\nAll available checks completed successfully.")


if __name__ == "__main__":
    main()
