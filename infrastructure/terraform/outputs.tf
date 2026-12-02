output "ec2_public_ip" {
  description = "Public IPv4 address of the Smash Cars Arena EC2 host"
  value       = aws_instance.game_host.public_ip
}

output "game_url" {
  description = "Direct browser URL to open Smash Cars Arena in Chrome"
  value       = "http://${aws_instance.game_host.public_ip}"
}

output "api_health_url" {
  description = "Health check endpoint when optional FastAPI backend is enabled"
  value       = "http://${aws_instance.game_host.public_ip}/api/health"
}

output "instance_id" {
  description = "EC2 instance ID"
  value       = aws_instance.game_host.id
}

output "security_group_id" {
  description = "Security Group ID protecting the EC2 instance"
  value       = aws_security_group.game_server.id
}
