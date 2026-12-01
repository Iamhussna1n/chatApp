terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.7"
    }
  }

  # Remote state with locking. Create the S3 bucket and DynamoDB table once
  # (exact commands in README.md), then uncomment and fill in:
  # backend "s3" {
  #   bucket         = "chatapp-terraform-state"
  #   key            = "chatapp/terraform.tfstate"
  #   region         = "us-east-1"
  #   dynamodb_table = "chatapp-terraform-locks"
  #   encrypt        = true
  # }
}

provider "aws" {
  region = var.aws_region
}
