# Inbound rules follow the security group table in deploy/TERRAFORM_HANDOFF.md.
# Port 5432 is not opened anywhere: each Postgres runs inside the private
# docker network of its own instance. SSH is closed unless admin_cidr is set;
# day-to-day access is SSM Session Manager.

resource "aws_security_group" "frontend" {
  name        = "${var.project_name}-frontend"
  description = "Public HTTP to the nginx frontend on EC2-1"
  vpc_id      = aws_vpc.main.id

  tags = merge(var.default_tags, { Name = "${var.project_name}-frontend" })
}

resource "aws_vpc_security_group_ingress_rule" "frontend_http" {
  security_group_id = aws_security_group.frontend.id
  description       = "Public HTTP to nginx"
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "frontend" {
  security_group_id = aws_security_group.frontend.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

resource "aws_security_group" "auth" {
  name        = "${var.project_name}-auth"
  description = "Auth service port 4001 from the frontend and messages SGs on EC2-2"
  vpc_id      = aws_vpc.main.id

  tags = merge(var.default_tags, { Name = "${var.project_name}-auth" })
}

resource "aws_vpc_security_group_ingress_rule" "auth_from_frontend" {
  security_group_id            = aws_security_group.auth.id
  description                  = "Auth API from the frontend SG"
  referenced_security_group_id = aws_security_group.frontend.id
  from_port                    = 4001
  to_port                      = 4001
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "auth_from_messages" {
  security_group_id            = aws_security_group.auth.id
  description                  = "Recipient checks from the messages SG"
  referenced_security_group_id = aws_security_group.messages.id
  from_port                    = 4001
  to_port                      = 4001
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "auth" {
  security_group_id = aws_security_group.auth.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

resource "aws_security_group" "messages" {
  name        = "${var.project_name}-messages"
  description = "Messages service port 4002 from the frontend SG on EC2-3"
  vpc_id      = aws_vpc.main.id

  tags = merge(var.default_tags, { Name = "${var.project_name}-messages" })
}

resource "aws_vpc_security_group_ingress_rule" "messages_from_frontend" {
  security_group_id            = aws_security_group.messages.id
  description                  = "Messages API from the frontend SG"
  referenced_security_group_id = aws_security_group.frontend.id
  from_port                    = 4002
  to_port                      = 4002
  ip_protocol                  = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "messages" {
  security_group_id = aws_security_group.messages.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

# Optional admin SSH. With admin_cidr null these create no rule at all.
resource "aws_vpc_security_group_ingress_rule" "frontend_ssh" {
  count             = var.admin_cidr == null ? 0 : 1
  security_group_id = aws_security_group.frontend.id
  description       = "Optional admin SSH"
  cidr_ipv4         = var.admin_cidr
  from_port         = 22
  to_port           = 22
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "auth_ssh" {
  count             = var.admin_cidr == null ? 0 : 1
  security_group_id = aws_security_group.auth.id
  description       = "Optional admin SSH"
  cidr_ipv4         = var.admin_cidr
  from_port         = 22
  to_port           = 22
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "messages_ssh" {
  count             = var.admin_cidr == null ? 0 : 1
  security_group_id = aws_security_group.messages.id
  description       = "Optional admin SSH"
  cidr_ipv4         = var.admin_cidr
  from_port         = 22
  to_port           = 22
  ip_protocol       = "tcp"
}
