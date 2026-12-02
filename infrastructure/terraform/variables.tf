variable "aws_region" {
  description = "AWS region for Smash Cars Arena deployment"
  type        = string
  default     = "ap-south-1"
}

variable "project_name" {
  description = "Project prefix for AWS resource names and tags"
  type        = string
  default     = "smash-cars-arena"
}

variable "instance_type" {
  description = "EC2 instance type (t3.small recommended: 2 vCPU, 2 GiB RAM)"
  type        = string
  default     = "t3.small"
}

variable "ebs_volume_size_gb" {
  description = "Root EBS gp3 volume size in GiB"
  type        = number
  default     = 20
}

variable "admin_cidr" {
  description = "Administrator IPv4 CIDR allowed to SSH (port 22), e.g., 203.0.113.10/32"
  type        = string

  validation {
    condition     = can(cidrhost(var.admin_cidr, 0)) && var.admin_cidr != "0.0.0.0/0"
    error_message = "admin_cidr must be a valid IPv4 CIDR and must not be 0.0.0.0/0 for SSH security."
  }
}

variable "existing_key_name" {
  description = "Optional existing EC2 Key Pair name. Leave empty if supplying ssh_public_key."
  type        = string
  default     = ""
}

variable "ssh_public_key" {
  description = "OpenSSH public key string used to create an EC2 key pair when existing_key_name is empty."
  type        = string
  default     = ""
}

variable "enable_backend" {
  description = "Whether to provision Python FastAPI + SQLite systemd service on the EC2 instance"
  type        = bool
  default     = true
}
