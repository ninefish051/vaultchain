#!/usr/bin/env bash
# Creates or updates the VaultChain base stack (infra/aws/vaultchain.yaml): VPC, RDS, secrets, CI role.
# The services are in the vaultchain-ecs stack: infra/aws/deploy-ecs.sh.
#   AWS_PROFILE=vaultchain ./infra/aws/deploy-stack.sh
# Optional env: STACK (vaultchain), AWS_REGION (ap-southeast-2)
set -euo pipefail
cd "$(dirname "$0")"
STACK="${STACK:-vaultchain}"
export AWS_REGION="${AWS_REGION:-ap-southeast-2}"

# RDS needs a full engine version. Resolve it only on first create; afterwards keep the stack's
# value (auto minor upgrades move the instance forward, and CloudFormation must not downgrade it).
EXTRA=()   # extra deploy arguments
if ! aws cloudformation describe-stacks --stack-name "$STACK" >/dev/null 2>&1; then
  PGV=$(aws rds describe-db-engine-versions --engine postgres --engine-version 16 --default-only \
    --query 'DBEngineVersions[0].EngineVersion' --output text)
  echo "PostgreSQL engine version: $PGV"
  EXTRA+=(--parameter-overrides "DbEngineVersion=${PGV}")
fi

aws cloudformation deploy \
  --stack-name "$STACK" \
  --template-file vaultchain.yaml \
  --capabilities CAPABILITY_IAM \
  --no-fail-on-empty-changeset \
  ${EXTRA[@]+"${EXTRA[@]}"}

aws cloudformation describe-stacks --stack-name "$STACK" \
  --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
