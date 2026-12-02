# Smash Cars Arena

A colorful, cartoon-style 3D single-player vehicular battle game built with **Three.js**, **WebGL 2**, and **Vite**, inspired by Smash Karts. Battle four autonomous AI karts across an obstacle-filled 3D arena using blasters, explosive rockets, timed bombs, and tactical power-ups directly inside Google Chrome — deployable to a single **AWS EC2 (Ubuntu)** host behind **Nginx** with an optional **Python FastAPI + SQLite** leaderboard API.

---

## 1. Project Overview

Smash Cars Arena runs 100% inside the browser with zero desktop game downloads required. A single-player 1v4 arena match runs for 3 minutes after a 3-second countdown, featuring responsive arcade driving physics, AI finite-state-machine opponents, pickups, damage/respawns, Web Audio sound effects, and an optional FastAPI high-score service. The game stays completely playable even if the backend is offline.

## 2. Architecture

- **Frontend (Browser / WebGL 2)**: Three.js + JavaScript ES Modules bundled by Vite (`frontend/dist/`).
- **3D Assets**: Low-poly cartoon `.glb` models generated via [generate_assets.py](scripts/generate_assets.py) and authorable in Blender via [blender_models.py](scripts/blender_models.py), loaded via `GLTFLoader` with automatic procedural Three.js fallbacks.
- **Backend (Optional)**: Python 3.13 FastAPI + Uvicorn + Pydantic + SQLite (`backend/`).
- **Deployment & Cloud**: Single AWS EC2 `t3.small` (Ubuntu Server 24.04 LTS, `ap-south-1`) running Nginx + optional Uvicorn systemd service + CloudWatch Agent, provisioned manually or via Terraform and updated via GitHub Actions.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for Mermaid diagrams and AWS `ap-south-1` cost estimates.

## 3. Features

- **1 vs 4 Arena Battle**: Player kart vs 4 distinct AI karts (`Blaze`, `Viper`, `Cobalt`, `Volt`).
- **5-State Enemy AI FSM**: `PATROL`, `CHASE`, `ATTACK`, `ESCAPE`, and `RECOVER` with 3-whisker obstacle avoidance.
- **Weapons & Combat**: Turbo Blaster, Rocket Launcher (splash AoE + smoke trail), Smash Bomb (fuse countdown + proximity trigger + knockback), and spinning mystery weapon crates.
- **4 Power-ups**: Speed Boost (`+32%` speed + full nitro), Repair Kit (`+45 HP`), Energy Shield (hex/Fresnel damage immunity bubble with hit ripples), and Weapon Overdrive (`+35%` damage, faster fire rate, triple blaster spread).
- **Realistic Motorsport PBR Graphics & Post-Processing**: Physically inspired atmospheric Rayleigh/Mie sky shader, live per-time-of-day PMREM cubemap reflections (`Clear Daylight`, `Golden Hour`, `Night Floodlit`), normal-mapped & roughness-mapped racing tarmac with wet reflective puddles, natural grass turf, concrete Jersey barriers, corrugated steel containers, sleek metallic micro-flake clearcoat cars with smoked laminated glass & 5-spoke alloy wheels + brake calipers, player-centered soft shadows (`PCFSoftShadowMap` / `VSMShadowMap`), optional `GTAOPass`, subtle `UnrealBloomPass`, `FXAA`/`SMAA`, optical nitro speed blur, pooled GPU smoke/skid-marks/sparks/shrapnel, collision-avoiding spring-arm camera with occluder fade, sleek carbon-glass HUD, and `Low / Medium / High / Ultra` quality presets with **`F3`** FPS counter toggle.
- **100% Procedural & Free Custom Assets**: All sky shaders, foliage, crowd, water puddles, skid/scorch decals, post-process shaders, `.glb` meshes ([generate_assets.py](scripts/generate_assets.py)), textures, SVG icons, and Web Audio effects are procedurally generated in-repo with zero paid or copyrighted assets.
- **Offline-Resilient Scoring**: Local `localStorage` records automatically sync with `/api/scores` when the FastAPI backend is reachable.

## 4. Technology Stack

- **Frontend**: Three.js, Vite, JavaScript ES Modules, HTML5, CSS3, WebGL 2, Vitest, ESLint
- **Backend**: Python 3.13, FastAPI, Uvicorn, Pydantic v2, SQLite, Pytest
- **3D Assets**: Blender (`bpy`), glTF 2.0 `.glb`, Pillow (textures), SVG (icons)
- **Cloud / DevOps**: AWS EC2, Ubuntu Server 24.04 LTS, Nginx, Terraform, GitHub Actions, AWS CloudWatch

## 5. Prerequisites & How to Install Everything

You need the following tools installed on your **development machine** (Windows) or **deployment server** (Ubuntu EC2):

### A. Install Base Tools on Windows (PowerShell)
```powershell
# 1. Install Git
winget install -e --id Git.Git

# 2. Install Node.js 22 LTS (includes npm)
winget install -e --id OpenJS.NodeJS.LTS

# 3. Install Python 3.13
winget install -e --id Python.Python.3.13

# 4. (Optional) Install Terraform & AWS CLI for automated cloud provisioning
winget install -e --id Hashicorp.Terraform
winget install -e --id Amazon.AWSCLI

# 5. (Optional) Install Blender if you want to edit .glb models visually
winget install -e --id BlenderFoundation.Blender
```
*Restart PowerShell after installation and verify:*
```powershell
git --version
node -v
npm -v
python --version
```

### B. Install Base Tools on Ubuntu Server (24.04 LTS / AWS EC2)
```bash
# 1. Update apt package index and install Nginx, Git, Python tools, curl
sudo apt-get update -y
sudo apt-get install -y git nginx curl ca-certificates python3 python3-venv python3-pip

# 2. Install Node.js 22 LTS (includes npm) via NodeSource
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

# 3. Verify all installed versions
git --version
node -v
npm -v
python3 --version
nginx -v
```

## 6. Project Installation (Cloning & Dependencies)

### Windows PowerShell
```powershell
# 1. Clone the repository and enter project directory
git clone https://github.com/KadaliBharat/smashgame.git
cd smashgame

# 2. Install frontend dependencies (Three.js, Vite, ESLint, Vitest)
cd frontend
npm install
cd ..

# 3. Create Python virtual environment and install backend/test packages
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r backend\requirements.txt

# 4. (Optional) Regenerate .glb 3D models, textures, and icons
pip install pillow
python scripts\generate_assets.py
```

### Linux Ubuntu 24.04 / EC2
```bash
# 1. Clone the repository and enter project directory
git clone https://github.com/KadaliBharat/smashgame.git
cd smashgame

# 2. Install frontend dependencies
cd frontend
npm install
cd ..

# 3. Create Python virtual environment and install backend/test packages
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r backend/requirements.txt

# 4. (Optional) Regenerate .glb 3D models, textures, and icons
pip install pillow
python3 scripts/generate_assets.py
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
Open `http://localhost:5173` in **Google Chrome**.

### Linux Ubuntu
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
| `S` / `Down Arrow` | Brake / Reverse |
| `A` / `Left Arrow` | Turn Left |
| `D` / `Right Arrow` | Turn Right |
| `Space` / `Enter` | Fire Weapon Forward |
| `Shift` | Nitro Speed Boost |
| `B` | Handbrake |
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
.\.venv\Scripts\Activate.ps1
pytest backend\tests -v

# Combined verification script
python scripts\test_all.py
```

### Linux Ubuntu / EC2
```bash
cd frontend && npm run lint && npm test && cd ..
source .venv/bin/activate && pytest backend/tests -v
python3 scripts/test_all.py
```

**Manual Browser Testing Checklist**:
1. Open the game URL in Chrome; verify the loading bar reaches 100% and the 3D arena renders with the menu orbit camera.
2. Click **Play Now**; confirm the camera snaps behind your red kart, the `3 -> 2 -> 1` countdown completes, and the `03:00` match timer begins ticking down.
3. Drive with `WASD`/Arrows, brake with `Space`, boost with `Shift`; verify karts collide cleanly with arena walls, pillars, barriers, and rival karts.
4. Aim with the mouse and hold/click Left Mouse Button to fire blasters; pick up mystery crates for Rockets & Bombs and verify AoE explosions + knockback.
5. Collect Speed Boost, Repair Kit, Energy Shield, and Weapon Overdrive pads; confirm HUD timers and effects update.
6. Press `Esc` to pause/resume, finish a match (or verify the end screen), test **Play Again**, and resize the browser window to confirm responsive layout and aspect ratio.

## 10. Production Build

### Windows PowerShell
```powershell
cd frontend
npm run build
npm run preview
# Or via Python automation:
python ..\scripts\build.py
```

### Linux Ubuntu / EC2
```bash
cd frontend && npm run build
```
The deployable static output is created in `frontend/dist/`.

## 11. Backend Setup (Optional)

The game runs 100% in the browser even without the backend. To enable persistent SQLite high scores and match statistics locally:

### Windows PowerShell
```powershell
.\.venv\Scripts\Activate.ps1
uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

### Linux Ubuntu
```bash
source .venv/bin/activate
uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Endpoints:
- `GET /api/health` — Service & SQLite health check
- `POST /api/scores` — Submit match score (`player_name`, `score`, `eliminations`, `victory`)
- `GET /api/scores?limit=10` — Retrieve top high scores
- `GET /api/stats` — Retrieve aggregate match statistics
- Interactive Swagger docs at `http://127.0.0.1:8000/docs`

## 12. Manual AWS EC2 Deployment (Step-by-Step)

If you created an Ubuntu EC2 instance manually in the AWS Console (without Terraform):

1. **AWS Console Security Group Rules**:
   - Open **EC2 → Instances → Security → Security Group → Edit inbound rules**.
   - Keep **SSH (22)** restricted to **My IP** (`<your-ip>/32`).
   - Add **HTTP (80)** from `0.0.0.0/0` (and **HTTPS (443)** if configuring TLS later).
2. **Connect via SSH** (MobaXterm, PuTTY, or OpenSSH):
   ```powershell
   ssh -i "C:\path\to\your-key.pem" ubuntu@<EC2_PUBLIC_IP>
   ```
3. **Install Nginx, Node.js 22, Python tools, and clone repo** (run Section 5B and Section 6 Linux commands on EC2).
4. **Build frontend & deploy static files to Nginx**:
   ```bash
   cd ~/smashgame/frontend
   npm install
   npm run lint
   npm test
   npm run build

   sudo mkdir -p /var/www/smash-cars-arena
   sudo rm -rf /var/www/smash-cars-arena/*
   sudo cp -r dist/* /var/www/smash-cars-arena/
   sudo chown -R www-data:www-data /var/www/smash-cars-arena
   ```
5. **Configure Nginx**:
   ```bash
   cd ~/smashgame
   sudo cp infrastructure/nginx/smash-cars-arena.conf /etc/nginx/sites-available/smash-cars-arena
   sudo rm -f /etc/nginx/sites-enabled/default
   sudo ln -sf /etc/nginx/sites-available/smash-cars-arena /etc/nginx/sites-enabled/smash-cars-arena
   sudo nginx -t
   sudo systemctl enable --now nginx
   sudo systemctl reload nginx
   ```
6. **(Optional) Install & start the FastAPI SQLite systemd service**:
   ```bash
   sudo mkdir -p /opt/smash-cars-arena/backend
   sudo cp -r ~/smashgame/backend/* /opt/smash-cars-arena/backend/
   sudo python3 -m venv /opt/smash-cars-arena/venv
   sudo /opt/smash-cars-arena/venv/bin/pip install --upgrade pip
   sudo /opt/smash-cars-arena/venv/bin/pip install -r /opt/smash-cars-arena/backend/requirements.txt
   sudo /opt/smash-cars-arena/venv/bin/pytest /opt/smash-cars-arena/backend/tests -v
   sudo chown -R www-data:www-data /opt/smash-cars-arena

   sudo tee /etc/systemd/system/smash-cars-backend.service > /dev/null <<'EOF'
   [Unit]
   Description=Smash Cars Arena Optional FastAPI Backend
   After=network.target

   [Service]
   User=www-data
   Group=www-data
   WorkingDirectory=/opt/smash-cars-arena
   Environment="SMASH_CARS_DB_PATH=/opt/smash-cars-arena/smash_cars_arena.db"
   ExecStart=/opt/smash-cars-arena/venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000 --workers 1
   Restart=always
   RestartSec=3

   [Install]
   WantedBy=multi-user.target
   EOF

   sudo systemctl daemon-reload
   sudo systemctl enable --now smash-cars-backend
   sudo systemctl status smash-cars-backend --no-pager
   ```
7. **Verify & Play**:
   ```bash
   curl -I http://127.0.0.1/
   curl -s http://127.0.0.1/api/health
   echo "Open in Chrome: http://$(curl -s https://checkip.amazonaws.com)"
   ```
8. **Updating EC2 After Code Changes**:
   ```bash
   cd ~/smashgame && git pull
   cd frontend && npm install && npm run lint && npm test && npm run build
   sudo rm -rf /var/www/smash-cars-arena/* && sudo cp -r dist/* /var/www/smash-cars-arena/
   sudo chown -R www-data:www-data /var/www/smash-cars-arena
   # If backend changed:
   sudo cp -r ~/smashgame/backend/* /opt/smash-cars-arena/backend/
   sudo systemctl restart smash-cars-backend
   ```

## 13. Automated Terraform Deployment (Alternative)

```powershell
cd infrastructure\terraform
Copy-Item terraform.tfvars.example terraform.tfvars
# Update admin_cidr (e.g., "YOUR_IP/32") and ssh_public_key in terraform.tfvars
terraform init
terraform validate
terraform plan
terraform apply
```
Recommended EC2 sizing: `t3.small` (2 vCPU, 2 GiB RAM), `20 GB gp3` encrypted EBS, `ap-south-1`, Ubuntu Server 24.04 LTS. `infrastructure/terraform/user_data.sh` automatically provisions Nginx, Python 3, Uvicorn/FastAPI (`smash-cars-backend.service`), and the AWS CloudWatch Unified Agent.

## 14. Nginx Configuration

[infrastructure/nginx/smash-cars-arena.conf](infrastructure/nginx/smash-cars-arena.conf) serves `frontend/dist` from `/var/www/smash-cars-arena`, enables gzip compression, sets security headers, handles `.glb`/`.wasm` MIME types, proxies `/api/` to `127.0.0.1:8000` (with graceful HTTP `503` JSON fallback when disabled), and falls back to `index.html`.

## 15. GitHub Actions CI/CD

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) runs ESLint, Vitest, Vite production build, and Pytest on every PR/push, then deploys `frontend/dist` and `backend/` to EC2 via SSH/SCP on `main` using `EC2_HOST`, `EC2_USER`, and `EC2_SSH_PRIVATE_KEY` secrets. See [docs/AWS_DEPLOYMENT_GUIDE.md](docs/AWS_DEPLOYMENT_GUIDE.md).

## 16. Troubleshooting

- **Stale cached JS after redeploy**: Hard-refresh Chrome with **`Ctrl + Shift + R`** (Windows/Linux) or **`Cmd + Shift + R`** (macOS).
- **WebGL 2 fallback message appears**: Enable hardware acceleration in Chrome (`chrome://settings/system`) and ensure updated GPU drivers.
- **502/503 on `/api/scores`**: FastAPI service is stopped or disabled; the game continues working normally using `localStorage`. Check `sudo systemctl status smash-cars-backend` on EC2.
- **Site times out on `http://<EC2_PUBLIC_IP>`**: Confirm inbound TCP port `80` (`0.0.0.0/0`) is open in the EC2 Security Group and `sudo systemctl status nginx` is active.
- **SSH timeout on EC2**: Verify your Security Group inbound rule for port `22` matches your current public IPv4 `/32`.

## 17. Security

- SSH (port 22) restricted strictly to `var.admin_cidr` (blocks `0.0.0.0/0`).
- Zero hardcoded AWS credentials or private keys in source control.
- IMDSv2 enforced on Terraform-provisioned EC2 instances (`http_tokens = "required"`).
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
