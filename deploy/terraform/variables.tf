variable "aws_region" {
  description = "AWS region to provision into."
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Prefix for resource names and secret paths."
  type        = string
  default     = "chatapp"
}

variable "instance_type" {
  description = "EC2 instance type for all three instances."
  type        = string
  default     = "t3.micro"
}

variable "repo_url" {
  description = "Public git URL of this repository, cloned by the instances at boot."
  type        = string
  default     = "https://github.com/Iamhussna1n/chatApp.git"
}

variable "github_repository" {
  description = "owner/repo the GitHub OIDC trust policy is scoped to; only this repository can assume the ECR publishing role."
  type        = string
  default     = "Iamhussna1n/chatApp"

  validation {
    condition     = can(regex("^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$", var.github_repository))
    error_message = "Use the owner/repo form, for example Iamhussna1n/chatApp: a full URL or a .git suffix becomes an OIDC subject that never matches, and the publish workflow then fails at AssumeRole rather than here."
  }
}

variable "source_ref" {
  description = "Git ref (branch, tag or SHA) the instances check out."
  type        = string
  default     = "main"
}

variable "docker_registry" {
  description = "Docker Hub namespace the compose files pull images from."
  type        = string
  default     = "hassnain123123"
}

variable "image_tag" {
  description = "Image tag the compose files pull."
  type        = string
  default     = "latest"
}

variable "compose_version" {
  description = "Pinned docker compose plugin release installed on the instances."
  type        = string
  default     = "v5.8.1"
}

variable "admin_cidr" {
  description = "Optional CIDR allowed to reach SSH (port 22) on all instances. Null means no SSH rule at all; access is SSM Session Manager only."
  type        = string
  default     = null
}

variable "default_tags" {
  description = "Tags applied to every taggable resource."
  type        = map(string)
  default = {
    Project   = "chatapp"
    ManagedBy = "terraform"
  }
}

variable "token_secret" {
  description = "Shared JWT signing secret. Null lets Terraform generate a random one in Secrets Manager."
  type        = string
  sensitive   = true
  default     = null
}

variable "internal_api_key" {
  description = "Shared internal service-to-service key. Null lets Terraform generate a random one."
  type        = string
  sensitive   = true
  default     = null
}

variable "auth_db_password" {
  description = "Auth PostgreSQL password. Null lets Terraform generate a random one."
  type        = string
  sensitive   = true
  default     = null
}

variable "messages_db_password" {
  description = "Messages PostgreSQL password. Null lets Terraform generate a random one."
  type        = string
  sensitive   = true
  default     = null
}

variable "resend_api_key" {
  description = "Resend API key for the messages service. Null lets Terraform generate a random placeholder value; set the real key here or rotate the secret later."
  type        = string
  sensitive   = true
  default     = null
}

variable "resend_from_email" {
  description = "Sender address the messages service uses with Resend."
  type        = string
  default     = "Hassnain <ourchatapp@hassnainsaleem.me>"
}
