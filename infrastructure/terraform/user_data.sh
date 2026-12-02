#!/usr/bin/env bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

ENABLE_BACKEND="${enable_backend}"

apt-get update -y
apt-get upgrade -y
apt-get install -y nginx curl unzip ca-certificates python3 python3-venv python3-pip

# Application directories
mkdir -p /var/www/smash-cars-arena
mkdir -p /opt/smash-cars-arena/backend

# Initial landing placeholder until CI/CD or deploy.py pushes Vite dist/
if [ ! -f /var/www/smash-cars-arena/index.html ]; then
  cat <<'HTML' > /var/www/smash-cars-arena/index.html
<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Smash Cars Arena — Provisioning</title></head>
<body style="font-family:sans-serif;background:#0f172a;color:#f8fafc;display:grid;place-items:center;height:100vh;margin:0;">
  <div style="text-align:center;">
    <h1>Smash Cars Arena</h1>
    <p>EC2 host initialized. Deploy frontend/dist via GitHub Actions or scripts/deploy.py.</p>
  </div>
</body>
</html>
HTML
fi
chown -R www-data:www-data /var/www/smash-cars-arena

# Configure Nginx virtual host
cat <<'NGINX' > /etc/nginx/sites-available/smash-cars-arena
${nginx_conf}
NGINX

rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/smash-cars-arena /etc/nginx/sites-enabled/smash-cars-arena
nginx -t
systemctl enable nginx
systemctl restart nginx

# Optional Python FastAPI + SQLite backend systemd service
if [ "$ENABLE_BACKEND" = "true" ]; then
  python3 -m venv /opt/smash-cars-arena/venv
  /opt/smash-cars-arena/venv/bin/pip install --upgrade pip
  /opt/smash-cars-arena/venv/bin/pip install "fastapi>=0.115.0" "uvicorn[standard]>=0.32.0" "pydantic>=2.9.0"

  touch /var/log/smash-cars-backend.log
  chown www-data:www-data /var/log/smash-cars-backend.log
  chown -R www-data:www-data /opt/smash-cars-arena

  cat <<'UNIT' > /etc/systemd/system/smash-cars-backend.service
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
StandardOutput=append:/var/log/smash-cars-backend.log
StandardError=append:/var/log/smash-cars-backend.log

[Install]
WantedBy=multi-user.target
UNIT

  systemctl daemon-reload
  systemctl enable smash-cars-backend
fi

# Install and start AWS CloudWatch Unified Agent
ARCH="$(dpkg --print-architecture)"
if [ "$ARCH" = "arm64" ]; then
  CW_ARCH="arm64"
else
  CW_ARCH="amd64"
fi

curl -fsSL "https://amazoncloudwatch-agent.s3.amazonaws.com/ubuntu/$CW_ARCH/latest/amazon-cloudwatch-agent.deb" -o /tmp/amazon-cloudwatch-agent.deb
dpkg -i -E /tmp/amazon-cloudwatch-agent.deb
rm -f /tmp/amazon-cloudwatch-agent.deb

cat <<'CWCFG' > /opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json
${cloudwatch_conf}
CWCFG

/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
  -a fetch-config \
  -m ec2 \
  -s \
  -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json
