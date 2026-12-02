# AWS EC2 Deployment Guide — Smash Cars Arena

This guide walks through provisioning a single **Ubuntu 24.04 LTS** `t3.small` EC2 instance in `ap-south-1` (Mumbai) with **Terraform**, **Nginx**, optional **FastAPI + SQLite**, **AWS CloudWatch**, and **GitHub Actions CI/CD**.

## 1. Prerequisites

- AWS account & AWS CLI configured locally (`aws configure` — never store keys in Git).
- Terraform `>= 1.6.0`.
- An SSH key pair (`ssh-keygen -t ed25519 -f ~/.ssh/smash-cars-arena`).
- Your public IPv4 address for locked-down SSH (`curl -4 https://checkip.amazonaws.com`).

## 2. Provision Infrastructure with Terraform

### Windows PowerShell
```powershell
cd infrastructure\terraform
Copy-Item terraform.tfvars.example terraform.tfvars
# Edit terraform.tfvars with your admin_cidr (e.g. "203.0.113.10/32") and ssh_public_key
terraform init
terraform plan
terraform apply
```

### Linux / macOS
```bash
cd infrastructure/terraform
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform plan
terraform apply
```

Terraform outputs:
- `ec2_public_ip`
- `game_url` (`http://<EC2_PUBLIC_IP>`)
- `api_health_url` (`http://<EC2_PUBLIC_IP>/api/health`)

## 3. Build and Deploy the Game Bundle

### Option A — Automated Python Deployment Script
```powershell
python scripts\build.py
python scripts\deploy.py --host <EC2_PUBLIC_IP> --user ubuntu --key "$env:USERPROFILE\.ssh\smash-cars-arena" --enable-backend
```

### Option B — GitHub Actions CI/CD
Configure these **Repository Secrets** under **Settings → Secrets and variables → Actions**:

| Secret / Variable | Type | Required | Description |
| --- | --- | --- | --- |
| `EC2_HOST` | Secret | Yes | Public IPv4 address from `terraform output -raw ec2_public_ip` |
| `EC2_USER` | Secret | Yes | `ubuntu` |
| `EC2_SSH_PRIVATE_KEY` | Secret | Yes | Full PEM/OpenSSH private key matching `ssh_public_key` |
| `EC2_SSH_PORT` | Secret | No | Defaults to `22` |
| `ENABLE_BACKEND` | Variable | No | `true` (default) or `false` for static-only Nginx hosting |

Push to `main` to trigger lint, tests, Vite build, pytest, SCP upload, Nginx reload, and health checks.

## 4. Enable HTTPS (Optional, When Domain Configured)

1. Point an `A` record (`arena.yourdomain.com`) to `<EC2_PUBLIC_IP>`.
2. SSH into the EC2 instance and install Certbot:
```bash
sudo apt-get update && sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d arena.yourdomain.com
```

## 5. Destroy Resources When Finished Testing

```powershell
cd infrastructure\terraform
terraform destroy
```
