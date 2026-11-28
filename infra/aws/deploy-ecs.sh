#!/usr/bin/env bash
# Creates or updates the ECS stack (infra/aws/ecs.yaml) next to the `vaultchain` stack, reusing its VPC,
# subnets, RDS and secrets.
#   ./infra/aws/deploy-ecs.sh                         # registries only (first run), or keep current settings
#   CREATE_SERVICES=true ./infra/aws/deploy-ecs.sh    # load balancer, NAT, ECS services, CodeDeploy
#   WORKER_COUNT=1 ./infra/aws/deploy-ecs.sh          # start price-indexer / oracle-publisher / keeper
# Needs CERT_ARN (ACM certificate for api.<domain> and agent.<domain>) once CREATE_SERVICES=true.
set -euo pipefail
cd "$(dirname "$0")"
export AWS_REGION="${AWS_REGION:-ap-southeast-2}"
STACK="${STACK:-vaultchain-ecs}"
BASE="${BASE_STACK:-vaultchain}"

res() { aws cloudformation describe-stack-resource --stack-name "$BASE" --logical-resource-id "$1" --query StackResourceDetail.PhysicalResourceId --output text; }
DB_ID=$(res Db)
read -r DB_HOST DB_SECRET <<<"$(aws rds describe-db-instances --db-instance-identifier "$DB_ID" --query 'DBInstances[0].[Endpoint.Address,MasterUserSecret.SecretArn]' --output text)"

# Keep the stack's current values for anything not given on the command line.
prev() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Parameters[?ParameterKey=='$1'].ParameterValue" --output text 2>/dev/null || true; }
CREATE_SERVICES="${CREATE_SERVICES:-$(prev CreateServices)}"; CREATE_SERVICES="${CREATE_SERVICES:-false}"; [ "$CREATE_SERVICES" = None ] && CREATE_SERVICES=false
WORKER_COUNT="${WORKER_COUNT:-$(prev WorkerCount)}"; WORKER_COUNT="${WORKER_COUNT:-0}"; [ "$WORKER_COUNT" = None ] && WORKER_COUNT=0
CERT_ARN="${CERT_ARN:-$(prev CertificateArn)}"; [ "$CERT_ARN" = None ] && CERT_ARN=""

aws cloudformation deploy \
  --stack-name "$STACK" \
  --template-file ecs.yaml \
  --capabilities CAPABILITY_IAM \
  --no-fail-on-empty-changeset \
  --parameter-overrides \
    "VpcId=$(res Vpc)" \
    "PublicSubnetA=$(res PublicSubnetA)" \
    "PublicRouteTable=$(res PublicRouteTable)" \
    "PrivateSubnetA=$(res PrivateSubnetA)" \
    "PrivateSubnetB=$(res PrivateSubnetB)" \
    "DbSecurityGroup=$(res DbSg)" \
    "DbHost=$DB_HOST" \
    "DbSecretArn=$DB_SECRET" \
    "AppSecretArn=$(res AppSecret)" \
    "CertificateArn=${CERT_ARN:-none}" \
    "CreateServices=$CREATE_SERVICES" \
    "WorkerCount=$WORKER_COUNT"

aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
