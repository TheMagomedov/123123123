CREATE TABLE `irrig_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	`auth` text NOT NULL,
	`recovery_hash` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `irrig_accounts_recovery_hash_unique` ON `irrig_accounts` (`recovery_hash`);--> statement-breakpoint
CREATE TABLE `irrig_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`system_id` text NOT NULL,
	`start_request` text NOT NULL,
	`accepted_version` integer NOT NULL,
	`zone_id` integer NOT NULL,
	`target` integer NOT NULL,
	`started_at` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`coast_per_mille` integer NOT NULL,
	`stopped_at` integer,
	FOREIGN KEY (`system_id`) REFERENCES `irrig_systems`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `irrig_run_command_idx` ON `irrig_runs` (`system_id`,`start_request`);--> statement-breakpoint
CREATE UNIQUE INDEX `irrig_run_version_idx` ON `irrig_runs` (`system_id`,`accepted_version`);--> statement-breakpoint
CREATE TABLE `irrig_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `irrig_accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `irrig_systems` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`created_by` text NOT NULL,
	`owner_id` text,
	`attached_at` integer,
	`created_at` integer NOT NULL,
	`pairing_hash` text,
	`pairing_expires` integer,
	FOREIGN KEY (`created_by`) REFERENCES `irrig_accounts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `irrig_accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `irrig_systems_pairing_hash_unique` ON `irrig_systems` (`pairing_hash`);--> statement-breakpoint
CREATE INDEX `irrig_system_owner_idx` ON `irrig_systems` (`owner_id`,`attached_at`);--> statement-breakpoint
CREATE INDEX `irrig_system_creator_idx` ON `irrig_systems` (`created_by`,`created_at`);