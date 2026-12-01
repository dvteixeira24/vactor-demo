-- Removes demo rows written by scripts/seed.ts from a database that already had
-- them. A database that was never seeded is unchanged.
DELETE FROM clip_plays WHERE user_id LIKE 'seed-user-%' OR clip_id LIKE 'seed-clip-%' OR user_id IN (SELECT id FROM user WHERE email LIKE '%@seed.vactor.local');
--> statement-breakpoint
DELETE FROM offers WHERE user_id LIKE 'seed-user-%' OR job_id LIKE 'seed-job-%' OR user_id IN (SELECT id FROM user WHERE email LIKE '%@seed.vactor.local');
--> statement-breakpoint
DELETE FROM clip_audio_attempts WHERE profile_id LIKE 'seed-profile-%' OR profile_id IN (SELECT id FROM profiles WHERE user_id LIKE 'seed-user-%' OR user_id IN (SELECT id FROM user WHERE email LIKE '%@seed.vactor.local'));
--> statement-breakpoint
DELETE FROM demo_clips WHERE id LIKE 'seed-clip-%' OR profile_id LIKE 'seed-profile-%' OR profile_id IN (SELECT id FROM profiles WHERE user_id LIKE 'seed-user-%' OR user_id IN (SELECT id FROM user WHERE email LIKE '%@seed.vactor.local'));
--> statement-breakpoint
DELETE FROM profiles WHERE id LIKE 'seed-profile-%' OR user_id LIKE 'seed-user-%' OR user_id IN (SELECT id FROM user WHERE email LIKE '%@seed.vactor.local');
--> statement-breakpoint
DELETE FROM session WHERE user_id LIKE 'seed-user-%' OR user_id IN (SELECT id FROM user WHERE email LIKE '%@seed.vactor.local');
--> statement-breakpoint
DELETE FROM account WHERE user_id LIKE 'seed-user-%' OR user_id IN (SELECT id FROM user WHERE email LIKE '%@seed.vactor.local');
--> statement-breakpoint
DELETE FROM verification WHERE identifier LIKE '%@seed.vactor.local%';
--> statement-breakpoint
DELETE FROM jobs WHERE id LIKE 'seed-job-%';
--> statement-breakpoint
DELETE FROM user WHERE id LIKE 'seed-user-%' OR email LIKE '%@seed.vactor.local';
