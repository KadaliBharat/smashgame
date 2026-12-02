# Smash Cars Arena

A colorful, cartoon-style 3D single-player vehicular battle game built with **Three.js**, **WebGL 2**, and **Vite**, inspired by Smash Karts. Battle four autonomous AI karts across an obstacle-filled 3D arena using blasters, explosive rockets, timed bombs, and tactical power-ups directly inside Google Chrome — deployable to a single **AWS EC2 (Ubuntu 24.04)** host behind **Nginx** with an optional **Python 3.13 FastAPI + SQLite** leaderboard API.

---

## 1. Project Overview

Smash Cars Arena runs 100% inside the browser with zero desktop game downloads required. A single-player 1v4 arena match runs for 3 minutes after a 3-second countdown, featuring responsive arcade driving physics, AI finite-state-machine opponents, pickups, damage/respawns, Web Audio sound effects, and an optional FastAPI high-score service. The game stays completely playable even if the backend is offline.

## 2. Architecture

- **Frontend (Browser / WebGL 2)**: Three.js + JavaScript ES Modules bundled by Vite (`frontend/dist/`).
- **3D Assets**: Low-poly cartoon `.glb` models generated via [generate_assets.py](scripts/generate_assets.py) and authorable in Blender via [blender_models.py](scripts/blender_models.py), loaded via `GLTFLoader` with automatic procedural Three.js fallbacks.
- **Backend (Optional)**: Python 3.13 FastAPI + Uvicorn + Pydantic + SQLite (`backend/`).
- **Deployment & Cloud**: Single AWS EC2 `t3.small` (Ubuntu 24.04 LTS, `ap-south-1`) running Nginx + optional Uvicorn systemd service + CloudWatch Agent, provisioned by Terraform and updated via GitHub Actions.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for Mermaid diagrams and AWS `ap-south-1` cost estimates.

## 3. Features

- **1 vs 4 Arena Battle**: Player kart vs 4 distinct AI karts (`Blaze`, `Viper`, `Cobalt`, `Volt`).
- **5-State Enemy AI FSM**: `PATROL`, `CHASE`, `ATTACK`, `ESCAPE`, and `RECOVER` with 3-whisker obstacle avoidance.
- **Weapons & Combat**: Turbo Blaster, Rocket Launcher (splash AoE + smoke trail), Smash Bomb (fuse countdown + proximity trigger + knockback), and spinning mystery weapon crates.
- **4 Power-ups**: Speed Boost (`+32%` speed + full nitro), Repair Kit (`+45 HP`), Energy Shield (damage immunity bubble), and Weapon Overdrive (`+35%` damage, faster fire rate, triple blaster spread).
- **Complete UI & Audio**: Main Menu, Controls Guide, Settings (sound, volume, shadow quality, optional Pointer Lock), Credits, live HUD, Pause Menu, Victory/Defeat End Screen, and synthesized Web Audio sound effects.
- **Offline-Resilient Scoring**: Local `localStorage` records automatically sync with `/api/scores` when the FastAPI backend is reachable.

## 4. Technology Stack

- **Frontend**: Three.js, Vite, JavaScript ES Modules, HTML5, CSS3, WebGL 2, Vitest, ESLint
- **Backend**: Python 3.13, FastAPI, Uvicorn, Pydantic v2, SQLite, Pytest
- **3D Assets**: Blender (`bpy`), glTF 2.0 `.glb`, Pillow (textures), SVG (icons)
- **Cloud / DevOps**: AWS EC2, Ubuntu Server 24.04 LTS, Nginx, Terraform, GitHub Actions, AWS CloudWatch

## 5. Prerequisites

- **Node.js 20+ / 22 LTS** and **npm**
- **Python 3.13**
- **Google Chrome** (with WebGL 2 hardware acceleration enabled)
- **Terraform 1.6+** and **AWS CLI v2** (for EC2 provisioning)
- **Blender 3.6+** *(optional — pre-generated `.glb` models are included and regenerable via Python)*

## 6. Installation

### Windows PowerShell
```powershell
cd C:\Users\"kadali bharat"\.gemini\antigravity\scratch\SmashCarsArena

# 1. Install frontend dependencies
cd frontend
npm install
cd ..

# 2. Create Python virtual environment and install backend/test tools
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r backend\requirements.txt
```

### Linux Ubuntu 24.04
```bash
cd SmashCarsArena

# 1. Install frontend dependencies
cd frontend
npm install
cd ..

# 2. Create Python virtual environment and install backend/test tools
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r backend/requirements.txt
```

## 7. Local Development

### Windows PowerShell
```powershell
# Run both Vite (port 5173) and FastAPI (port 8000):
python scripts\dev.py

# Or run frontend standalone (no backend required):
cd frontend
npm run dev
```
Open `http://localhost:5173` in Google Chrome.

### Linux Ubuntu 24.04
```bash
# Run both Vite and FastAPI:
python3 scripts/dev.py

# Or frontend standalone:
cd frontend && npm run dev
```

## 8. Game Controls

| Input | Action |
| --- | --- |
| `W` / `Up Arrow` | Accelerate |
| `S` / `Down Arrow` | Reverse |
| `A` / `Left Arrow` | Turn Left |
| `D` / `Right Arrow` | Turn Right |
| `Space` | Brake |
| `Shift` | Nitro Speed Boost |
| `Mouse` | Aim Weapon Turret (Raycast or optional Pointer Lock) |
| `Left Mouse Button` | Fire Weapon |
| `Escape` | Pause / Resume Game |

## 9. Testing

### Windows PowerShell
```powershell
# Frontend ESLint + Vitest unit tests
cd frontend
npm run lint
npm test
cd ..

# Backend Pytest API & SQLite tests
pytest backend\tests -v

# Combined verification script
python scripts\test_all.py
```

### Linux Ubuntu 24.04
```bash
cd frontend && npm run lint && npm test && cd ..
pytest backend/tests -v
python3 scripts/test_all.py
```

**Manual Browser Testing Checklist**:
1. Open `http://localhost:5173` in Chrome; verify loading bar reaches 100% and 3D arena renders with orbit camera.
2. Click **Play Now**; confirm `3 -> 2 -> 1` countdown and `03:00` match timer begin.
3. Drive with `WASD`/Arrows, brake with `Space`, boost with `Shift`; verify karts collide cleanly with arena walls, pillars, barriers, and rival karts.
4. Aim with mouse and hold/click Left Mouse Button to fire blasters; pick up crates for Rockets & Bombs and verify AoE explosions + knockback.
5. Collect Speed Boost, Repair Kit, Energy Shield, and Weapon Overdrive pads; confirm HUD timers and effects update.
6. Press `Esc` to pause/resume, finish a match (or verify end screen), test **Play Again**, and resize the browser window to confirm responsive layout and aspect ratio.

## 10. Production Build

### Windows PowerShell
```powershell
cd frontend
npm run build
npm run preview
# Or via Python automation:
python ..\scripts\build.py
```

### Linux Ubuntu 24.04
```bash
cd frontend && npm run build
```
The deployable static output is created in `frontend/dist/`.

## 11. Backend Setup (Optional)

### Windows PowerShell
```powershell
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

### Linux Ubuntu 24.04
```bash
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Endpoints:
- `GET /api/health` — Service & SQLite health check
- `POST /api/scores` — Submit match score (`player_name`, `score`, `eliminations`, `victory`)
- `GET /api/scores?limit=10` — Retrieve top high scores
- `GET /api/stats` — Retrieve aggregate match statistics
- Interactive Swagger docs at `http://127.0.0.1:8000/docs`

## 12. Terraform Deployment

```powershell
cd infrastructure\terraform
Copy-Item terraform.tfvars.example terraform.tfvars
# Update admin_cidr and ssh_public_key in terraform.tfvars
terraform init
terraform validate
terraform plan
terraform apply
```

## 13. EC2 Setup

Recommended testing instance: `t3.small` (2 vCPU, 2 GiB RAM), `20 GB gp3` encrypted EBS, `ap-south-1`, Ubuntu Server 24.04 LTS. `infrastructure/terraform/user_data.sh` automatically installs Nginx, Python 3, Uvicorn/FastAPI (`smash-cars-backend.service`), and the AWS CloudWatch Unified Agent.

## 14. Nginx Configuration

`infrastructure/nginx/smash-cars-arena.conf` serves `frontend/dist` from `/var/www/smash-cars-arena`, enables gzip compression, sets security headers, handles `.glb`/`.wasm` MIME types, proxies `/api/` to `127.0.0.1:8000` (with graceful HTTP `503` JSON fallback when disabled), and falls back to `index.html`.

## 15. GitHub Actions CI/CD

`.github/workflows/deploy.yml` runs ESLint, Vitest, Vite production build, and Pytest on every PR/push, then deploys `frontend/dist` and `backend/` to EC2 via SSH/SCP on `main` using `EC2_HOST`, `EC2_USER`, and `EC2_SSH_PRIVATE_KEY` secrets. See [docs/AWS_DEPLOYMENT_GUIDE.md](docs/AWS_DEPLOYMENT_GUIDE.md).

## 16. Troubleshooting

- **WebGL 2 fallback message appears**: Enable hardware acceleration in Chrome (`chrome://settings/system`) and ensure updated GPU drivers.
- **502/503 on `/api/scores`**: FastAPI service is stopped or disabled; the game continues working normally using `localStorage`. Check `sudo systemctl status smash-cars-backend` on EC2.
- **SSH timeout on EC2**: Verify `admin_cidr` in `terraform.tfvars` matches your current public IPv4 `/32`.

## 17. Security

- SSH (port 22) restricted strictly to `var.admin_cidr` (blocks `0.0.0.0/0`).
- Zero hardcoded AWS credentials or private keys in source control.
- IMDSv2 enforced on the EC2 instance (`http_tokens = "required"`).
- Strict Pydantic v2 input validation + parameterized SQLite queries.
- Nginx security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`).

## 18. Future Improvements

- Additional arena maps (Desert Canyon, Neon Rooftop) selectable from Main Menu.
- Authoritative WebSocket multiplayer rooms on AWS ECS/EC2.
- Optional Prometheus + Grafana metrics stack alongside CloudWatch.
- Custom kart skins & garage unlocks.

---

## Resume-Ready Project Description

> **Smash Cars Arena — Browser-Based 3D Vehicular Combat Game & AWS Cloud Pipeline**
> Engineered a 60 FPS single-player 3D battle-kart game in JavaScript ES Modules, Three.js, WebGL 2, and Vite featuring custom arcade vehicle physics, spatial AABB/impulse collision detection, projectile/AoE weapon systems, power-ups, Web Audio synthesis, and a 5-state finite-state-machine enemy AI. Built an optional Python 3.13 FastAPI + SQLite score API with Pydantic validation and offline-resilient `localStorage` fallback, backed by Vitest and Pytest test suites. Automated infrastructure provisioning on AWS EC2 (Ubuntu 24.04 LTS) with Terraform, Nginx reverse proxy hardening, CloudWatch monitoring, and a 12-stage GitHub Actions CI/CD pipeline.
#   s m a s h g a m e  
 