# The three images Stage 11 ("Publish the scanned release" in the plan)
# pushes, named after the deploy/ec2-N-* stacks they come from. Tag
# immutability and scan-on-push are what make a published digest trustworthy.

locals {
  ecr_repositories = ["frontend", "auth", "messages"]
}

resource "aws_ecr_repository" "chatapp" {
  for_each = toset(local.ecr_repositories)

  name                 = "${var.project_name}-${each.key}"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = var.default_tags
}

# Only untagged images expire: those are the manifests a retag leaves behind,
# which would otherwise be billed forever. The tagged release images (the
# commit SHA and vN.N.N tags Stage 11 publishes) are never matched here, so a
# rollback to any published release still pulls.
resource "aws_ecr_lifecycle_policy" "chatapp" {
  for_each = aws_ecr_repository.chatapp

  repository = each.value.name

  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Expire untagged images after 7 days"
      selection = {
        tagStatus   = "untagged"
        countType   = "sinceImagePushed"
        countUnit   = "days"
        countNumber = 7
      }
      action = {
        type = "expire"
      }
    }]
  })
}