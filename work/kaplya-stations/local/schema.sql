CREATE TABLE irrig_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL,
  auth TEXT NOT NULL,
  recovery_hash TEXT UNIQUE
);
CREATE TABLE irrig_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES irrig_accounts(id),
  expires_at INTEGER NOT NULL
);
CREATE TABLE irrig_systems (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES irrig_accounts(id),
  owner_id TEXT REFERENCES irrig_accounts(id),
  attached_at INTEGER,
  created_at INTEGER NOT NULL,
  pairing_hash TEXT UNIQUE,
  pairing_expires INTEGER
);
CREATE INDEX irrig_system_owner_idx ON irrig_systems(owner_id, attached_at);
CREATE INDEX irrig_system_creator_idx ON irrig_systems(created_by, created_at);
CREATE TABLE irrig_runs (
  id TEXT PRIMARY KEY NOT NULL,
  system_id TEXT NOT NULL REFERENCES irrig_systems(id),
  start_request TEXT NOT NULL,
  accepted_version INTEGER NOT NULL,
  zone_id INTEGER NOT NULL,
  target INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  coast_per_mille INTEGER NOT NULL,
  stopped_at INTEGER
);
CREATE UNIQUE INDEX irrig_run_command_idx ON irrig_runs(system_id, start_request);
CREATE UNIQUE INDEX irrig_run_version_idx ON irrig_runs(system_id, accepted_version);
