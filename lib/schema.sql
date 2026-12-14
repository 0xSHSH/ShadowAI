CREATE TABLE IF NOT EXISTS workspaces (
 id TEXT PRIMARY KEY, key_hash TEXT UNIQUE NOT NULL, created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS scans (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 id TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN ('sms','email','url','file','voice')),
 score INTEGER CHECK(score BETWEEN 0 AND 100),
 model_score REAL CHECK(model_score BETWEEN 0 AND 100),
 findings INTEGER NOT NULL CHECK(findings BETWEEN 0 AND 50), scan_time BIGINT NOT NULL,
 PRIMARY KEY (workspace_id,id)
);
CREATE INDEX IF NOT EXISTS scans_workspace_time ON scans(workspace_id,scan_time DESC);
CREATE TABLE IF NOT EXISTS rate_limits (
 key TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires_at BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_expiry ON rate_limits(expires_at);
