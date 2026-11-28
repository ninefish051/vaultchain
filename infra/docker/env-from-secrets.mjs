// Preloaded before every service (node --import). On ECS the task gets whole secrets as JSON:
//   APP_SECRETS_JSON  = Secrets Manager vaultchain/prod  -> each key becomes an env var (unless already set)
//   DB_SECRET_JSON    = the RDS-managed secret ({username, password}) + DB_HOST/DB_PORT/DB_NAME -> DATABASE_URL
// Keys added later with put-secrets.sh then work without changing the task definition.
// Elsewhere (EC2 compose, local dev) these variables are absent and this file does nothing.
const env = process.env;

if (env.APP_SECRETS_JSON) {
  for (const [k, v] of Object.entries(JSON.parse(env.APP_SECRETS_JSON))) {
    if (env[k] === undefined && v !== null && v !== "") env[k] = String(v);
  }
  delete env.APP_SECRETS_JSON;
}

if (!env.DATABASE_URL && env.DB_SECRET_JSON && env.DB_HOST) {
  const { username, password } = JSON.parse(env.DB_SECRET_JSON);
  const u = encodeURIComponent(username);
  const p = encodeURIComponent(password);
  // RDS PostgreSQL 16 enforces TLS; traffic stays inside the VPC.
  env.DATABASE_URL = `postgres://${u}:${p}@${env.DB_HOST}:${env.DB_PORT ?? "5432"}/${env.DB_NAME ?? "vaultchain"}?sslmode=no-verify`;
}
delete env.DB_SECRET_JSON;
