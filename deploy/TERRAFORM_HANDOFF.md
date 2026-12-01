# Terraform Deployment Handoff Spec

This document specifies everything Terraform needs to provision and boot the 3-EC2 microservices deployment.
The infrastructure is implemented as Terraform in [deploy/terraform/](terraform/README.md).

## 1. Docker Images to Pull

All custom images are built for `linux/amd64` (standard EC2 `t2.micro` / `t3.micro`):

1. `hassnain123123/chatapp-frontend:latest` (Nginx + React static build)
2. `hassnain123123/chatapp-auth:latest` (Node.js Auth microservice)
3. `hassnain123123/chatapp-messages:latest` (Node.js Messages microservice)
4. Official `postgres:16-alpine` (used on EC2-2 and EC2-3 via their `docker-compose.yml` files)

---

## 2. EC2 Provisioning Order & Networking

All 3 EC2 instances must be in the **same AWS VPC** so they can communicate via **Private IPs**.
Provision **EC2-2** first (or pass its `private_ip` into EC2-1 and EC2-3 `user_data`), and **EC2-3**'s `private_ip` into EC2-1 `user_data`.

- **EC2-1 (Frontend + Nginx Gateway)**: Attach an **Elastic IP** (or use public IP), install Docker + Docker Compose plugin.
- **EC2-2 (User Auth + Auth Postgres)**: Install Docker + Docker Compose plugin.
- **EC2-3 (Messages + Messages Postgres)**: Install Docker + Docker Compose plugin.

> **Outbound Internet Requirement**: EC2-2 and EC2-3 must have outbound internet access (either in a public subnet with restricted inbound Security Groups, or in a private subnet behind a NAT Gateway) so they can install Docker, pull images from Docker Hub, and allow `messages-service` on EC2-3 to call `api.resend.com` over HTTPS.

---

## 3. Security Group Rules

| Instance              | Inbound Port | Allowed Source              | Purpose                                                   |
| :-------------------- | :----------- | :-------------------------- | :-------------------------------------------------------- |
| **EC2-1 (Frontend)**  | `80` (TCP)   | `0.0.0.0/0`                 | Public HTTP traffic to Nginx                              |
| **EC2-1 (Frontend)**  | `22` (TCP)   | Admin IP                    | SSH (optional)                                            |
| **EC2-2 (User Auth)** | `4001` (TCP) | **EC2-1 SG** & **EC2-3 SG** | `/api/auth/*` from Nginx + recipient checks from Messages |
| **EC2-2 (User Auth)** | `22` (TCP)   | Admin IP                    | SSH (optional)                                            |
| **EC2-3 (Messages)**  | `4002` (TCP) | **EC2-1 SG** only           | `/api/messages/*` from Nginx                              |
| **EC2-3 (Messages)**  | `22` (TCP)   | Admin IP                    | SSH (optional)                                            |

> **Important**: Port `5432` (PostgreSQL) is **NOT** published to the host on EC2-2 or EC2-3. Postgres is isolated inside each instance's private Docker network.

---

## 4. Compose Files & Environment Variables Per Instance

Each EC2 directory under `deploy/` contains a ready-to-run `docker-compose.yml` and `.env.example`. On each EC2 instance, place its `docker-compose.yml` and `.env` in a folder (e.g. `/opt/chatapp/`) and run `docker compose up -d`.

- **EC2-1 (`deploy/ec2-1-frontend/docker-compose.yml`)**
  Required `.env`:

  ```env
  DOCKER_REGISTRY=hassnain123123
  IMAGE_TAG=latest
  AUTH_SERVICE_HOST=<ec2_2_private_ip>
  AUTH_SERVICE_PORT=4001
  MESSAGES_SERVICE_HOST=<ec2_3_private_ip>
  MESSAGES_SERVICE_PORT=4002
  ```

- **EC2-2 (`deploy/ec2-2-auth/docker-compose.yml`)**
  Required `.env`:

  ```env
  DOCKER_REGISTRY=hassnain123123
  IMAGE_TAG=latest
  POSTGRES_USER=authuser
  POSTGRES_PASSWORD=<secret>
  POSTGRES_DB=auth_db
  TOKEN_SECRET=<shared_jwt_secret>
  INTERNAL_API_KEY=<shared_internal_api_key>
  ```

- **EC2-3 (`deploy/ec2-3-messages/docker-compose.yml`)**
  Required `.env`:
  ```env
  DOCKER_REGISTRY=hassnain123123
  IMAGE_TAG=latest
  POSTGRES_USER=msguser
  POSTGRES_PASSWORD=<secret>
  POSTGRES_DB=messages_db
  TOKEN_SECRET=<shared_jwt_secret>
  INTERNAL_API_KEY=<shared_internal_api_key>
  AUTH_SERVICE_HOST=<ec2_2_private_ip>
  AUTH_SERVICE_PORT=4001
  RESEND_API_KEY=<resend_api_key>
  RESEND_FROM_EMAIL=Hassnain <ourchatapp@hassnainsaleem.me>
  ```

> **Note**: `TOKEN_SECRET` and `INTERNAL_API_KEY` must match between EC2-2 and EC2-3.

---

## Frontend container port

The frontend image runs Nginx as UID 101 on container port 8080. The EC2 Compose
file maps host port 80 to container port 8080, so the host security group and
external health-check URL remain on port 80. For a direct container target, use
port 8080 instead. Authentication and messaging retain ports 4001 and 4002.

## 5. Health Checks

- Frontend + Nginx: `GET http://<EC2-1_PUBLIC_IP>/healthz` -> `200 ok`
- Auth Service: `GET http://<EC2-2_PRIVATE_IP>:4001/health` -> `200 {"status":"ok","service":"auth-service"}`
- Messages Service: `GET http://<EC2-3_PRIVATE_IP>:4002/health` -> `200 {"status":"ok","service":"messages-service"}`
