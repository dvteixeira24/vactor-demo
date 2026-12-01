DROP INDEX `profiles_handle_idx`;--> statement-breakpoint
CREATE INDEX `clip_plays_user_id_idx` ON `clip_plays` (`user_id`);