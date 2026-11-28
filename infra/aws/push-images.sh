#!/usr/bin/env bash
# Builds the service images for linux/arm64 (Fargate Graviton) and pushes them to ECR,
# tagged with the git commit and `latest`.
#   ./infra/aws/push-images.sh                 # all services
#   ./infra/aws/push-images.sh api keeper      # some
set -euo pipefail
cd "$(dirname "$0")/../.."
export AWS_REGION="${AWS_REGION:-ap-southeast-2}"
REGISTRY="$(aws sts get-caller-identity --query Account --output text).dkr.ecr.${AWS_REGION}.amazonaws.com"
TAG="${TAG:-$(git rev-parse --short=12 HEAD)}"
SERVICES=("$@"); [ ${#SERVICES[@]} -eq 0 ] && SERVICES=(api agent price-indexer oracle-publisher keeper)

aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY" >/dev/null
for s in "${SERVICES[@]}"; do
  echo "==> $s:$TAG"
  docker buildx build --platform linux/arm64 -f infra/docker/Dockerfile.service --build-arg "SERVICE=$s" \
    -t "$REGISTRY/vaultchain/$s:$TAG" -t "$REGISTRY/vaultchain/$s:latest" --push .
done
echo "pushed tag $TAG"
