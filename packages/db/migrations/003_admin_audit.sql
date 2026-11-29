-- Operations back office: every admin read and action is recorded here.
CREATE TABLE IF NOT EXISTS admin_audit (
  id          bigserial PRIMARY KEY,
  admin       text NOT NULL,
  action      text NOT NULL,            -- view_overview | remove_listing
  target      text,                     -- listing id, etc.
  detail      jsonb NOT NULL DEFAULT '{}',
  ip          text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_audit_created ON admin_audit (created_at DESC);
