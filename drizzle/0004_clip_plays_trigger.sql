CREATE TRIGGER `clip_plays_increment`
AFTER INSERT ON `clip_plays`
BEGIN
	UPDATE `demo_clips` SET `play_count` = `play_count` + 1 WHERE `id` = NEW.`clip_id`;
END;--> statement-breakpoint
