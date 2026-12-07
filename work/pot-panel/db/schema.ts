import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const stations = sqliteTable("pot_stations", {
  owner: text("owner").primaryKey(),
  revision: integer("revision").notNull(),
  snapshot: text("snapshot").notNull()
});
