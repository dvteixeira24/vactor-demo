ALTER TABLE `demo_clips` ADD `duration_verified` integer DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE VIEW profile_audio_usage AS
SELECT profile_id,
       SUM(CAST(duration_sec * 1000 AS INTEGER) +
           (duration_sec * 1000 > CAST(duration_sec * 1000 AS INTEGER))) AS stored_ms,
       SUM(NOT duration_verified) AS unverified_count
FROM demo_clips WHERE status = 'ready' GROUP BY profile_id;
--> statement-breakpoint
CREATE TABLE clip_audio_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  replace_id TEXT UNIQUE REFERENCES demo_clips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL,
  tags TEXT NOT NULL,
  audio_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  duration_sec REAL NOT NULL,
  duration_ms INTEGER NOT NULL CHECK (duration_ms > 0),
  reserved_ms INTEGER NOT NULL CHECK (reserved_ms >= 0),
  file_size INTEGER NOT NULL,
  peaks TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('staged', 'processing', 'failed')),
  error TEXT,
  claim_id TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
--> statement-breakpoint
CREATE INDEX clip_audio_attempts_profile_idx ON clip_audio_attempts(profile_id);
--> statement-breakpoint
CREATE TABLE clip_audio_cleanup (
  audio_key TEXT PRIMARY KEY NOT NULL,
  delete_after INTEGER NOT NULL DEFAULT (unixepoch())
);
--> statement-breakpoint
CREATE TRIGGER clip_audio_attempt_removed AFTER DELETE ON clip_audio_attempts
WHEN NOT EXISTS (SELECT 1 FROM demo_clips WHERE audio_key = OLD.audio_key)
BEGIN
  INSERT OR IGNORE INTO clip_audio_cleanup (audio_key, delete_after)
  VALUES (OLD.audio_key, CASE WHEN OLD.status = 'staged' THEN OLD.updated_at + 600 ELSE unixepoch() END);
END;
--> statement-breakpoint
CREATE TRIGGER clip_audio_deleted AFTER DELETE ON demo_clips
BEGIN
  INSERT OR IGNORE INTO clip_audio_cleanup (audio_key) VALUES (OLD.audio_key);
END;
--> statement-breakpoint
CREATE TRIGGER clip_audio_replaced AFTER UPDATE OF audio_key ON demo_clips
WHEN OLD.audio_key <> NEW.audio_key
BEGIN
  INSERT OR IGNORE INTO clip_audio_cleanup (audio_key) VALUES (OLD.audio_key);
END;
