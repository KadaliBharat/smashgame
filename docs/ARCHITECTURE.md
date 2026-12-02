# Smash Cars Arena — System Architecture

## 1. High-Level Topology

```mermaid
flowchart LR
    Browser["Player Browser<br/>Google Chrome (WebGL 2 + Three.js)"]
    Nginx["Nginx Reverse Proxy & Static Server<br/>Port 80 / 443 · Gzip · Security Headers"]
    Static["Vite Production Build<br/>/var/www/smash-cars-arena"]
    API["Optional Python 3.13 FastAPI<br/>127.0.0.1:8000 (Uvicorn)"]
    DB[("SQLite Database<br/>smash_cars_arena.db")]
    CW["AWS CloudWatch<br/>Metrics & Log Groups"]

    Browser -->|"HTTP / HTTPS"| Nginx
    Nginx -->|"Static HTML/JS/GLB/PNG/SVG"| Static
    Nginx -->|"Proxy /api/* (optional)"| API
    API --> DB
    Nginx -.->|"Access / Error Logs"| CW
    API -.->|"Backend Logs"| CW
```

## 2. Frontend Game Engine Data Flow (60 Hz Fixed Timestep)

```mermaid
flowchart TD
    Main["main.js<br/>WebGL 2 Check + Loading Progress"] --> Game["game.js<br/>Fixed Timestep Loop (1/60s)"]
    Game --> Input["input.js<br/>WASD / Arrows / Mouse Raycast / Pointer Lock"]
    Game --> Player["player.js"]
    Game --> Enemies["enemy.js (x4)"]
    Enemies --> AI["enemyAI.js<br/>FSM: PATROL / CHASE / ATTACK / ESCAPE / RECOVER"]
    Player --> Physics["carPhysics.js"]
    Enemies --> Physics
    Physics --> Collision["collision.js<br/>Bounds + AABB Obstacles + Kart Impulse"]
    Game --> Weapons["weapons.js & projectiles.js<br/>Blaster / Rocket / Bomb + Crates"]
    Weapons --> Health["health.js<br/>HP, Shield Absorption, Particles"]
    Game --> Powerups["powerups.js<br/>Boost / Health / Shield / Overdrive"]
    Game --> Scoring["scoring.js & gameManager.js<br/>3s Countdown, 3m Match, Standings"]
    Game --> Audio["audio.js (Web Audio API)"]
    Game --> UI["ui.js + style.css"]
    Game -.->|"Optional HTTP /api/scores"| API["api.js -> FastAPI"]
```

## 3. AWS EC2 (`ap-south-1` Mumbai) Low-Cost Testing Estimate

| Cost Component | Configuration | Approximate Monthly On-Demand Cost (USD) | Notes |
| --- | --- | --- | --- |
| **Compute** | `t3.small` (2 vCPU, 2 GiB RAM, Linux) | ~\$15.00 – \$16.50 / mo (~\$0.022/hr) | AWS Free Tier accounts can test on `t3.micro`/`t2.micro` (eligible 750 hrs/mo), then scale to `t3.small` for headroom. Stop EC2 when idle to pay \$0 compute. |
| **EBS Storage** | `20 GB gp3` (3000 IOPS baseline) | ~\$1.80 – \$2.00 / mo | Charged continuously while volume exists (even when EC2 is stopped). |
| **Data Transfer** | Inbound free; Outbound internet egress | First 100 GB/mo free across AWS (then ~\$0.109/GB in `ap-south-1`) | Initial Three.js + GLB bundle is < 1 MB gzipped; negligible transfer cost for testing. |
| **CloudWatch** | Standard EC2 CPU/Network metrics + 14-day log retention | \$0–\$2 / mo (Free tier covers 10 custom metrics + 5 GB logs/mo) | Basic 5-min EC2 metrics are free; custom agent metrics are minimal. |
