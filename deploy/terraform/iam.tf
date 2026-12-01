resource "aws_kms_key" "secrets" {
  description             = "Encrypts the ${var.project_name} Secrets Manager secrets"
  enable_key_rotation     = true
  deletion_window_in_days = 7

  tags = merge(var.default_tags, { Name = "${var.project_name}-secrets" })
}

resource "aws_kms_alias" "secrets" {
  name          = "alias/${var.project_name}-secrets"
  target_key_id = aws_kms_key.secrets.key_id
}

resource "aws_iam_role" "instance" {
  name = "${var.project_name}-instance"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "ec2.amazonaws.com" }
        Action    = "sts:AssumeRole"
      },
    ]
  })

  tags = var.default_tags
}

resource "aws_iam_role_policy_attachment" "ssm_core" {
  role       = aws_iam_role.instance.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

# Scoped to exactly the secrets this stack creates and the KMS key that
# encrypts them; the instance role can do nothing else with either service.
resource "aws_iam_role_policy" "instance_secrets" {
  name = "${var.project_name}-instance-secrets"
  role = aws_iam_role.instance.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "secretsmanager:DescribeSecret",
        ]
        Resource = [
          aws_secretsmanager_secret.shared.arn,
          aws_secretsmanager_secret.auth_db.arn,
          aws_secretsmanager_secret.messages_db.arn,
          aws_secretsmanager_secret.resend.arn,
        ]
      },
      {
        Effect   = "Allow"
        Action   = "kms:Decrypt"
        Resource = aws_kms_key.secrets.arn
        Condition = {
          StringEquals = {
            "kms:ViaService" = "secretsmanager.${var.aws_region}.amazonaws.com"
          }
        }
      },
    ]
  })
}

resource "aws_iam_instance_profile" "instance" {
  name = "${var.project_name}-instance"
  role = aws_iam_role.instance.name
}

# Stage 11 authenticates through GitHub OIDC, so no long-lived AWS access key
# exists anywhere. Sources read before writing this provider:
# https://docs.aws.amazon.com/IAM/latest/UserGuide/id_roles_providers_create_oidc.html
# and
# https://registry.terraform.io/providers/hashicorp/aws/latest/docs/resources/iam_openid_connect_provider
resource "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"

  # The audience aws-actions/configure-aws-credentials asks for.
  client_id_list = ["sts.amazonaws.com"]

  # No thumbprint_list: the IAM guide above states that AWS verifies an IdP's
  # JWKS TLS certificate against its own library of trusted root CAs and falls
  # back to a configured thumbprint only when that certificate is not signed by
  # one of those CAs, and the provider reference names GitHub as such an IdP,
  # where a configured thumbprint is retained but not used for verification.
  # With the argument omitted IAM derives the thumbprint itself, so a
  # remembered value would add nothing.
  tags = var.default_tags
}

locals {
  # main is the protected branch this repository merges through and the plan
  # names one production environment, so those two subjects are the only ones
  # trusted. There is no wildcard repo subject, and pull requests and tags
  # cannot assume the role. GitHub lets an OIDC sub be only one value, so
  # "environment:production AND branch main" cannot be written as a single
  # condition: the production environment must also be restricted to main in
  # Settings - Environments (deployment branch protection), which the README
  # lists as a prerequisite.
  github_oidc_subjects = [
    "repo:${var.github_repository}:ref:refs/heads/main",
    "repo:${var.github_repository}:environment:production",
  ]
}

resource "aws_iam_role" "ecr_publish" {
  name = "${var.project_name}-ecr-publish"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
        Action    = "sts:AssumeRoleWithWebIdentity"
        Condition = {
          StringEquals = {
            "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
            "token.actions.githubusercontent.com:sub" = local.github_oidc_subjects
          }
        }
      },
    ]
  })

  tags = var.default_tags
}

# Stage 11 needs only push and layer operations on the three repositories in
# ecr.tf; pulling happens on the instances through their own role.
resource "aws_iam_role_policy" "ecr_publish" {
  name = "${var.project_name}-ecr-publish"
  role = aws_iam_role.ecr_publish.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        # IAM treats this one action as account-wide; it accepts no resource.
        Effect   = "Allow"
        Action   = "ecr:GetAuthorizationToken"
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:CompleteLayerUpload",
          "ecr:InitiateLayerUpload",
          "ecr:PutImage",
          "ecr:UploadLayerPart",
        ]
        Resource = [for repository in aws_ecr_repository.chatapp : repository.arn]
      },
    ]
  })
}
