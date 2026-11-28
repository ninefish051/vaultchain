# AWS (ap-southeast-2, Sydney)

The organization SCP allows only this region; the account is on the AWS Free plan.

| Stack | Template | Deploy | Contents |
|---|---|---|---|
| `vaultchain` | `vaultchain.yaml` | `./deploy-stack.sh` | VPC, private subnets, RDS PostgreSQL 16, Secrets Manager `vaultchain/prod`, S3 evidence bucket, CloudWatch Logs, GitHub OIDC deploy role |
| `vaultchain-ecs` | `ecs.yaml` | `./deploy-ecs.sh` | ECR, ALB (ACM TLS), NAT gateway (fixed egress IP for HSP), ECS Fargate services, CodeDeploy canary for `api` |

Other scripts: `push-images.sh` (build ARM64 images and push to ECR outside CI), `put-secrets.sh` (add service keys),
`create-hot-wallets.sh` (oracle signer and relayer keys straight into Secrets Manager), `create-e2e-wallets.sh` (testnet
test wallets), `appspec-api.yaml` (CodeDeploy app spec used by CI).

Releases go through GitHub Actions (`.github/workflows/ci.yml`). Full runbook: `docs/部署与运维手册.md` §10.
The first version ran on a single EC2 host with Docker Compose; it was removed on 2026-11-28.
`infra/docker-compose.yml` remains for local development only.
