output "frontend_url" {
  description = "Public URL of the nginx frontend (EC2-1)."
  value       = "http://${aws_eip.frontend.public_ip}"
}

output "frontend_eip" {
  description = "Elastic IP attached to EC2-1."
  value       = aws_eip.frontend.public_ip
}

output "frontend_health_url" {
  description = "Health check from deploy/TERRAFORM_HANDOFF.md section 5."
  value       = "http://${aws_eip.frontend.public_ip}/healthz"
}

output "auth_private_ip" {
  description = "Private IP of EC2-2 (auth service + auth Postgres)."
  value       = aws_instance.auth.private_ip
}

output "auth_health_url" {
  description = "Health check from deploy/TERRAFORM_HANDOFF.md section 5."
  value       = "http://${aws_instance.auth.private_ip}:4001/health"
}

output "messages_private_ip" {
  description = "Private IP of EC2-3 (messages service + messages Postgres)."
  value       = aws_instance.messages.private_ip
}

output "messages_health_url" {
  description = "Health check from deploy/TERRAFORM_HANDOFF.md section 5."
  value       = "http://${aws_instance.messages.private_ip}:4002/health"
}

output "vpc_id" {
  value = aws_vpc.main.id
}

output "public_subnet_ids" {
  value = [for subnet in aws_subnet.public : subnet.id]
}

output "app_subnet_ids" {
  value = [for subnet in aws_subnet.app : subnet.id]
}

output "db_subnet_ids" {
  value = [for subnet in aws_subnet.db : subnet.id]
}

output "frontend_security_group_id" {
  value = aws_security_group.frontend.id
}

output "auth_security_group_id" {
  value = aws_security_group.auth.id
}

output "messages_security_group_id" {
  value = aws_security_group.messages.id
}
