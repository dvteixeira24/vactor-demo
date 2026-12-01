ALTER TABLE `jobs` ADD `owner_id` text REFERENCES user(id) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE `jobs` ADD `closed_at` integer;--> statement-breakpoint
CREATE INDEX `jobs_owner_id_idx` ON `jobs` (`owner_id`);--> statement-breakpoint
ALTER TABLE `offers` ADD `read_at` integer;