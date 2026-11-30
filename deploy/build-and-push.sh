#!/usr/bin/env bash
set -euo pipefail

# Usage:
#   DOCKER_REGISTRY=yourdockeruser ./deploy/build-and-push.sh
# Optional overrides:
#   IMAGE_TAG=v1.0.0 PLATFORM=linux/amd64 ./deploy/build-and-push.sh

DOCKER_REGISTRY="${DOCKER_REGISTRY:?Set DOCKER_REGISTRY (e.g., your Docker Hub username or ECR URI)}"
IMAGE_TAG="${IMAGE_TAG:-latest}"
PLATFORM="${PLATFORM:-linux/amd64}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Building and pushing images for platform: ${PLATFORM}"
echo "Registry: ${DOCKER_REGISTRY}, Tag: ${IMAGE_TAG}"

docker buildx build \
  --platform "${PLATFORM}" \
  -t "${DOCKER_REGISTRY}/chatapp-frontend:${IMAGE_TAG}" \
  --push \
  "${ROOT_DIR}/frontend/chatApp"

docker buildx build \
  --platform "${PLATFORM}" \
  -t "${DOCKER_REGISTRY}/chatapp-auth:${IMAGE_TAG}" \
  --push \
  "${ROOT_DIR}/services/auth-service"

docker buildx build \
  --platform "${PLATFORM}" \
  -t "${DOCKER_REGISTRY}/chatapp-messages:${IMAGE_TAG}" \
  --push \
  "${ROOT_DIR}/services/messages-service"

echo "Done! All 3 images pushed."
