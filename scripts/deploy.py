"""
Automated SSH/SCP deployment script to deploy Smash Cars Arena onto an AWS EC2 Ubuntu 24.04 host.

Usage:
    python scripts/deploy.py --host 13.232.XX.XX --user ubuntu --key path/to/key.pem --enable-backend
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "frontend" / "dist"
BACKEND_DIR = ROOT_DIR / "backend"


def run_cmd(cmd: list[str]) -> None:
    print(f">>> {' '.join(cmd)}")
    subprocess.run(cmd, check=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Deploy Smash Cars Arena to AWS EC2 via SSH/SCP.")
    parser.add_argument("--host", required=True, help="EC2 public IP or hostname")
    parser.add_argument("--user", default="ubuntu", help="SSH username (default: ubuntu)")
    parser.add_argument("--key", required=True, help="Path to private SSH .pem key")
    parser.add_argument("--port", default="22", help="SSH port (default: 22)")
    parser.add_argument(
        "--enable-backend",
        action="store_true",
        help="Also deploy FastAPI backend and restart systemd service",
    )
    args = parser.parse_args()

    for tool in ("ssh", "scp"):
        if not shutil.which(tool):
            raise SystemExit(f"Error: '{tool}' command not found in PATH.")

    if not (DIST_DIR / "index.html").exists():
        print("frontend/dist not found; building production bundle first...")
        run_cmd([sys.executable, str(ROOT_DIR / "scripts" / "build.py")])

    target = f"{args.user}@{args.host}"
    ssh_base = ["ssh", "-i", args.key, "-p", args.port, "-o", "StrictHostKeyChecking=accept-new", target]
    scp_base = ["scp", "-i", args.key, "-P", args.port, "-o", "StrictHostKeyChecking=accept-new", "-r"]

    # Stage and swap static frontend bundle atomically
    run_cmd([*ssh_base, "mkdir -p /tmp/smash-cars-dist /var/www/smash-cars-arena"])
    run_cmd([*scp_base, f"{DIST_DIR}/.", f"{target}:/tmp/smash-cars-dist/"])
    run_cmd(
        [
            *ssh_base,
            "sudo rm -rf /var/www/smash-cars-arena/* && "
            "sudo cp -r /tmp/smash-cars-dist/* /var/www/smash-cars-arena/ && "
            "sudo chown -R www-data:www-data /var/www/smash-cars-arena && "
            "rm -rf /tmp/smash-cars-dist",
        ]
    )

    if args.enable_backend:
        run_cmd([*ssh_base, "mkdir -p /tmp/smash-cars-backend"])
        run_cmd([*scp_base, f"{BACKEND_DIR}/.", f"{target}:/tmp/smash-cars-backend/"])
        run_cmd(
            [
                *ssh_base,
                "sudo mkdir -p /opt/smash-cars-arena/backend && "
                "sudo cp -r /tmp/smash-cars-backend/* /opt/smash-cars-arena/backend/ && "
                "rm -rf /tmp/smash-cars-backend && "
                "sudo /opt/smash-cars-arena/venv/bin/pip install -r /opt/smash-cars-arena/backend/requirements.txt && "
                "sudo systemctl restart smash-cars-backend",
            ]
        )

    run_cmd([*ssh_base, "sudo nginx -t && sudo systemctl reload nginx"])

    validate_cmd = [
        sys.executable,
        str(ROOT_DIR / "scripts" / "validate_deploy.py"),
        "--url",
        f"http://{args.host}",
    ]
    if args.enable_backend:
        validate_cmd.append("--check-api")
    run_cmd(validate_cmd)


if __name__ == "__main__":
    main()
