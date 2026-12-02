"""
Validates deployment files, required frontend/backend artifacts, and optional live EC2 endpoint.
"""

from __future__ import annotations

import argparse
import json
import struct
import urllib.error
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent

REQUIRED_PATHS = [
    "frontend/index.html",
    "frontend/package.json",
    "frontend/vite.config.js",
    "frontend/public/models/kart_chassis.glb",
    "frontend/public/models/kart_wheel.glb",
    "frontend/public/models/rocket_launcher.glb",
    "frontend/public/models/bomb.glb",
    "frontend/public/models/crate.glb",
    "frontend/public/models/barrier.glb",
    "backend/main.py",
    "backend/requirements.txt",
    "infrastructure/terraform/main.tf",
    "infrastructure/terraform/variables.tf",
    "infrastructure/terraform/outputs.tf",
    "infrastructure/terraform/user_data.sh",
    "infrastructure/nginx/smash-cars-arena.conf",
    "infrastructure/cloudwatch/amazon-cloudwatch-agent.json",
    ".github/workflows/deploy.yml",
]


def check_files() -> None:
    missing = [rel for rel in REQUIRED_PATHS if not (ROOT_DIR / rel).exists()]
    if missing:
        raise SystemExit(f"Missing required deployment files:\n  - " + "\n  - ".join(missing))

    # Verify GLB headers
    for glb in (ROOT_DIR / "frontend" / "public" / "models").glob("*.glb"):
        raw = glb.read_bytes()
        magic, version, length = struct.unpack("<4sII", raw[:12])
        if magic != b"glTF" or version != 2 or length != len(raw):
            raise SystemExit(f"Corrupt GLB asset: {glb}")

    # Verify CloudWatch JSON
    cw_path = ROOT_DIR / "infrastructure" / "cloudwatch" / "amazon-cloudwatch-agent.json"
    json.loads(cw_path.read_text(encoding="utf-8"))
    print(f"Verified all {len(REQUIRED_PATHS)} deployment artifacts and GLB/JSON manifests.")


def check_live_url(base_url: str, check_api: bool) -> None:
    base = base_url.rstrip("/")
    print(f"Checking frontend availability at {base}/ ...")
    with urllib.request.urlopen(f"{base}/", timeout=10) as resp:
        if resp.status != 200:
            raise SystemExit(f"Frontend returned HTTP {resp.status}")
        html = resp.read().decode("utf-8", errors="ignore")
        if "Smash Cars Arena" not in html:
            raise SystemExit("Unexpected HTML returned from frontend endpoint.")
    print("Frontend HTTP 200 OK.")

    if check_api:
        print(f"Checking backend health at {base}/api/health ...")
        with urllib.request.urlopen(f"{base}/api/health", timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            if resp.status != 200 or payload.get("status") != "ok":
                raise SystemExit(f"Backend health check failed: {payload}")
        print("Backend /api/health OK.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate Smash Cars Arena deployment artifacts.")
    parser.add_argument("--url", help="Optional live EC2 base URL (e.g., http://13.232.0.10)")
    parser.add_argument("--check-api", action="store_true", help="Also verify /api/health endpoint.")
    args = parser.parse_args()

    check_files()
    if args.url:
        try:
            check_live_url(args.url, args.check_api)
        except urllib.error.URLError as exc:
            raise SystemExit(f"Live endpoint check failed: {exc}") from exc


if __name__ == "__main__":
    main()
