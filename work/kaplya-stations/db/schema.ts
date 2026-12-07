import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const irrigAccounts = sqliteTable("irrig_accounts", {
  id: text("id").primaryKey(),
  createdAt: integer("created_at").notNull(),
  auth: text("auth").notNull(),
  recoveryHash: text("recovery_hash").unique(),
});

export const irrigSessions = sqliteTable("irrig_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  ownerId: text("owner_id").notNull().references(() => irrigAccounts.id),
  expiresAt: integer("expires_at").notNull(),
});

export const irrigSystems = sqliteTable("irrig_systems", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  name: text("name").notNull(),
  createdBy: text("created_by").notNull().references(() => irrigAccounts.id),
  ownerId: text("owner_id").references(() => irrigAccounts.id),
  attachedAt: integer("attached_at"),
  createdAt: integer("created_at").notNull(),
  pairingHash: text("pairing_hash").unique(),
  pairingExpires: integer("pairing_expires"),
}, (table) => [
  index("irrig_system_owner_idx").on(table.ownerId, table.attachedAt),
  index("irrig_system_creator_idx").on(table.createdBy, table.createdAt),
]);

export const irrigRuns = sqliteTable("irrig_runs", {
  id: text("id").primaryKey(),
  systemId: text("system_id").notNull().references(() => irrigSystems.id),
  startRequest: text("start_request").notNull(),
  acceptedVersion: integer("accepted_version").notNull(),
  zoneId: integer("zone_id").notNull(),
  target: integer("target").notNull(),
  startedAt: integer("started_at").notNull(),
  durationMs: integer("duration_ms").notNull(),
  coastPerMille: integer("coast_per_mille").notNull(),
  stoppedAt: integer("stopped_at"),
}, (table) => [
  uniqueIndex("irrig_run_command_idx").on(table.systemId, table.startRequest),
  uniqueIndex("irrig_run_version_idx").on(table.systemId, table.acceptedVersion),
]);
