# Terraform deployment for chatApp

This directory provisions the three-EC2 topology specified in
[deploy/TERRAFORM_HANDOFF.md](../TERRAFORM_HANDOFF.md): a public frontend
(EC2-1) and two private application instances (EC2-2 auth, EC2-3 messages),
each running its `deploy/ec2-N-*` docker-compose stack with PostgreSQL inside
the instance's private docker network.

## What is provisioned

- VPC `10.20.0.0/16` across two Availability Zones with an internet gateway.
- Public subnets `10.20.0.0/24` and `10.20.1.0/24`; private application
  subnets `10.20.10.0/24` and `10.20.11.0/24`; private database subnets
  `10.20.20.0/24` and `10.20.21.0/24`, each with its own route table.
- One NAT gateway with one Elastic IP in the first public subnet.
- Security groups exactly per the handoff table: frontend 80 from
  `0.0.0.0/0`; auth 4001 from the frontend and messages security groups;
  messages 4002 from the frontend security group only. Port 5432 is not
  opened anywhere. SSH stays closed (`admin_cidr` is null by default); access
  is SSM Session Manager only.
- Three EC2 instances (default `t3.micro`) on the latest Amazon Linux 2023
  AMI resolved through the public SSM parameter, 8 GiB encrypted gp3 root
  volume, IMDSv2 required. EC2-1 gets an Elastic IP; EC2-2 and EC2-3 have no
  public IP.
- One instance role with `AmazonSSMManagedInstanceCore`,
  `secretsmanager:GetSecretValue` scoped to the four secrets below, and
  `kms:Decrypt` scoped to the Secrets Manager KMS key.
- Three Amazon ECR repositories, `chatapp-frontend`, `chatapp-auth` and
  `chatapp-messages`, with immutable image tags, scan on push, and a lifecycle
  policy that expires untagged images after 7 days (tagged release images
  never expire).
- A GitHub OIDC identity provider for `token.actions.githubusercontent.com`
  and a `chatapp-ecr-publish` role, trusted only by this repository on `main`
  and by the `production` environment, with `ecr:GetAuthorizationToken` plus
  the push and layer operations on those three repositories only. Publishing
  authenticates with OIDC tokens, so no long-lived AWS access key exists.
- Secrets Manager (encrypted with a dedicated KMS key): `chatapp/shared`
  (`token_secret`, `internal_api_key`), `chatapp/auth-db`,
  `chatapp/messages-db`, `chatapp/resend`. Values are generated with
  `random_password` unless the matching sensitive variable overrides them.
  No credential value is written into Terraform, user data, compose files or
  logs.

## Monthly cost estimate

On-demand prices in `us-east-1`, 730 hours per month:

| Item                                   | Calculation       | USD/month |
| :------------------------------------- | :---------------- | --------: |
| 3 x t3.micro EC2                       | 3 x $0.0104 x 730 |     22.78 |
| 1 NAT gateway                          | $0.045 x 730      |     32.85 |
| 2 Elastic IPs (both attached, so free) | -                 |      0.00 |
| 3 x 8 GiB gp3 root volumes             | 3 x 8 x $0.08     |      1.92 |
| 1 KMS key                              | flat              |      1.00 |
| 4 Secrets Manager secrets              | 4 x $0.40         |      1.60 |
| 3 ECR repositories                     | 2 GB x $0.10      |      0.20 |
| **Total**                              |                   | **60.35** |

Excludes NAT data processing ($0.045/GB), outbound data transfer and the
S3/DynamoDB state backend (a few cents). ECR storage is billed per GB-month at
$0.10 (https://aws.amazon.com/ecr/pricing/), so the 2 GB above is three small
services with a handful of immutable release tags each; the lifecycle policy
keeps untagged layers from accumulating, and pulling an image from ECR to an
EC2 instance in the same region is free. Prices are list prices; Savings Plans
or Spot would lower the EC2 line.

## Deviation from the plan

The plan asks for one NAT gateway per Availability Zone. To keep cost down
this stack runs a single shared NAT gateway in the first public subnet (see
the `shortcut` comment in `main.tf`): both private route tables route
`0.0.0.0/0` through it. The upgrade path (a second NAT gateway and EIP in the
second public subnet, one per AZ) is named in that comment. No promised
feature is affected; only AZ-level NAT failover is given up.

The plan lists five separate roles: ECR publishing, application deployment,
application-instance, database-instance and Terraform provisioning. This stack
creates the application-instance role (`iam.tf`) and the ECR publishing role
above, each scoped to its own task. The application-deployment,
database-instance and Terraform-provisioning roles are not created here
because nothing in this stack assumes them yet: the first two belong to the
stage 12 delivery workflow, and provisioning runs with whatever operator
credentials execute `terraform apply`. They land with their consumer rather
than as unused resources.

## Prerequisites

- Terraform 1.17.2 or newer on linux/amd64 (CI installs the checksum-verified
  1.17.2 build through `.github/workflows/scripts/install-tool.sh terraform`).
- AWS CLI v2 configured with credentials that can create the resources above.
- An S3 bucket and DynamoDB table for the remote state (below).
- In the GitHub repository settings, the `production` environment restricted
  to the `main` branch (Settings, Environments, deployment branches). The OIDC
  trust policy cannot combine an environment claim with a branch claim, so
  this rule is what keeps production deployments to merges of `main`.

## Create the S3 backend once

```bash
aws s3api create-bucket --bucket chatapp-terraform-state --region us-east-1 \
  --create-bucket-configuration LocationConstraint=us-east-1
# For us-east-1 omit the --create-bucket-configuration flag entirely.
aws s3api put-bucket-versioning --bucket chatapp-terraform-state \
  --versioning-configuration Status=Enabled --region us-east-1
aws s3api put-bucket-encryption --bucket chatapp-terraform-state --region us-east-1 \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
aws s3api put-public-access-block --bucket chatapp-terraform-state --region us-east-1 \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws dynamodb create-table --table-name chatapp-terraform-locks --region us-east-1 \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST
```

Then uncomment the `backend "s3"` block in `versions.tf`, set the bucket,
key, region and table names to match, and run `terraform init` (add
`-migrate-state` if state already exists locally).

## Apply

```bash
cd deploy/terraform
cp terraform.tfvars.example terraform.tfvars   # optional; edit placeholders
terraform init                                 # once, or after backend change
terraform plan
terraform apply
terraform output                               # URLs and IPs listed below
```

## Tear down

```bash
cd deploy/terraform
terraform destroy
```

Destroying also deletes the Secrets Manager secrets, which AWS then keeps for
a 7-day recovery window, and releases both Elastic IPs. The KMS key enters its
own 7-day deletion window. Empty and delete the state bucket and lock table
afterwards if the account is being closed.

## How the .env files are populated at runtime

Each instance's user data renders `templates/bootstrap.sh.tftpl`. The script
installs Docker and the pinned compose plugin, clones this public repository
at the pinned `source_ref` (default `main`), copies the matching
`deploy/ec2-N-*` directory's `docker-compose.yml` to `/opt/chatapp`, and
writes `/opt/chatapp/.env` (mode 0600) in a single heredoc: static values
(registry, tag, peer private IPs) come from Terraform, and every credential
is fetched with `aws secretsmanager get-secret-value` through the instance
role and expanded by the shell only into the file. A `chatapp.service`
systemd unit then runs `docker compose up -d`, including after a reboot.

## Health checks

From `terraform output` (also documented in the handoff):

- Frontend: `GET http://<frontend_eip>/healthz` returns `200 ok`.
- Auth: `GET http://<auth_private_ip>:4001/health` returns
  `200 {"status":"ok","service":"auth-service"}` (run from EC2-1 or over SSM).
- Messages: `GET http://<messages_private_ip>:4002/health` returns
  `200 {"status":"ok","service":"messages-service"}` (run from EC2-1 or over
  SSM).

## CI

Stage 03 Linting in `.github/workflows/ci.yml` runs
`terraform fmt -check -recursive`, `terraform init -backend=false` and
`terraform validate` against this directory, and Dependabot tracks the
providers weekly (`package-ecosystem: terraform` in
`.github/dependabot.yml`).
