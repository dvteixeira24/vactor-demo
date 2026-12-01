/**
 * Seeds 10 actors, 30 playable clips, and 10 jobs. Tones are written to
 * DATA_DIR/media/clips/seed, so seeded clips stream through /api/audio.
 *
 * Run via `pnpm db:seed`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { downsamplePeaks } from "../src/lib/audio/peaks";
import { slugifyHandle } from "../src/lib/handles";
import { actors, clipIdeas, jobs } from "../src/db/seed-data";
import { openDatabase, runMigrations } from "../src/db/migrate";
import { MEDIA_DIR } from "../src/lib/paths";

const SAMPLE_RATE = 8000;
const PEAK_BUCKETS = 300;
const SEED_MEDIA_DIR = path.join(MEDIA_DIR, "clips", "seed");

// Frequencies for the small pool of generated tones.
const TONE_FREQS = [196, 233, 262, 311, 349, 392, 440, 523];

function esc(value: string): string {
  return value.replace(/'/g, "''");
}

function makeTone(freq: number, seconds: number) {
  const samples = new Float32Array(SAMPLE_RATE * seconds);
  for (let i = 0; i < samples.length; i += 1) {
    const t = i / SAMPLE_RATE;
    const fade = Math.min(1, t / 0.15, (seconds - t) / 0.2);
    const tremolo = 0.55 + 0.45 * Math.sin(2 * Math.PI * 2.5 * t);
    samples[i] = Math.sin(2 * Math.PI * freq * t) * 0.6 * tremolo * Math.max(0, fade);
  }
  return samples;
}

function toWav(samples: Float32Array): Buffer {
  const n = samples.length;
  const buffer = Buffer.alloc(44 + n * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + n * 2, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buffer;
}

// Production must stay empty; this is local development and E2E only.
if (process.env.NODE_ENV === "production") {
  throw new Error("Refusing to seed demo data in production.");
}

mkdirSync(SEED_MEDIA_DIR, { recursive: true });

// 1. Generate tones + peaks.
const tones = TONE_FREQS.map((freq, index) => {
  const seconds = 6 + index * 1.5;
  const samples = makeTone(freq, seconds);
  const wav = toWav(samples);
  const file = `tone-${index + 1}.wav`;
  writeFileSync(path.join(SEED_MEDIA_DIR, file), wav);
  return {
    key: `clips/seed/${file}`,
    durationSec: Number(seconds.toFixed(2)),
    fileSize: wav.length,
    peaks: downsamplePeaks(samples, PEAK_BUCKETS),
  };
});

// 2. Build SQL.
const statements: string[] = [];
const now = Date.now();

// Upsert users first. If an email collision aborts, no demo rows are lost.
actors.forEach((actor, i) => {
  const userId = `seed-user-${i + 1}`;
  const createdAt = now - (actors.length - i) * 86_400_000;
  const email = `${slugifyHandle(actor.name)}@seed.vactor.local`;

  statements.push(
    `INSERT INTO user (id,name,email,email_verified,image,created_at,updated_at) VALUES ('${userId}','${esc(actor.name)}','${email}',1,NULL,${createdAt},${createdAt}) ` +
      `ON CONFLICT(id) DO UPDATE SET name=excluded.name,email=excluded.email,email_verified=excluded.email_verified,image=excluded.image,updated_at=excluded.updated_at;`,
  );
});

// Only reset seed rows. Real profiles, clips and offers must survive a reseed.
statements.push("DELETE FROM offers WHERE user_id LIKE 'seed-user-%';");
statements.push("DELETE FROM demo_clips WHERE id LIKE 'seed-clip-%';");
statements.push("DELETE FROM profiles WHERE id LIKE 'seed-profile-%';");

actors.forEach((actor, i) => {
  const userId = `seed-user-${i + 1}`;
  const profileId = `seed-profile-${i + 1}`;
  const createdAt = now - (actors.length - i) * 86_400_000;

  statements.push(
    `INSERT OR REPLACE INTO profiles (id,user_id,handle,display_name,tagline,bio,location,avatar_key,cover_key,languages,accent,voice_tags,website_url,years_experience,is_published,created_at,updated_at) VALUES (` +
      `'${profileId}','${userId}','${slugifyHandle(actor.name)}','${esc(actor.name)}',` +
      `'${esc(actor.tagline)}','${esc(actor.bio)}','${esc(actor.location)}',NULL,NULL,` +
      `'${esc(JSON.stringify(actor.languages))}','${esc(actor.accent)}','${esc(JSON.stringify(actor.voiceTags))}',` +
      `NULL,${actor.years},1,${createdAt},${createdAt});`,
  );
});

// Upsert jobs in place. INSERT OR REPLACE deletes the row first, which would
// cascade away real offers that point at these demo jobs.
const jobColumns = [
  "title",
  "client_name",
  "description",
  "category",
  "budget_min",
  "budget_max",
  "rate_type",
  "currency",
  "location_type",
  "deadline",
  "tags",
  "is_active",
  "posted_at",
] as const;
const jobUpdate = jobColumns
  .map((column) => `${column}=excluded.${column}`)
  .join(",");

jobs.forEach((job, i) => {
  const createdAt = now - (jobs.length - i) * 43_200_000;
  const deadline = new Date(now + job.deadlineInDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
  statements.push(
    `INSERT INTO jobs (id,${jobColumns.join(",")}) VALUES (` +
      `'seed-job-${i + 1}','${esc(job.title)}','${esc(job.clientName)}','${esc(job.description)}','${job.category}',` +
      `${job.budgetMin},${job.budgetMax},'${job.rateType}','${job.currency}','${job.locationType}','${deadline}',` +
      `'${esc(JSON.stringify(job.tags))}',1,${createdAt}) ` +
      `ON CONFLICT(id) DO UPDATE SET ${jobUpdate};`,
  );
});

actors.forEach((actor, actorIndex) => {
  const profileId = `seed-profile-${actorIndex + 1}`;
  for (let k = 0; k < 3; k += 1) {
    const idea = clipIdeas[(actorIndex * 3 + k) % clipIdeas.length];
    const tone = tones[(actorIndex + k) % tones.length];
    const clipId = `seed-clip-${actorIndex + 1}-${k + 1}`;
    const createdAt = now - (actorIndex * 3 + k + 1) * 5_400_000;
    const playCount = 40 + ((actorIndex * 37 + k * 91) % 4000);
    statements.push(
      `INSERT OR REPLACE INTO demo_clips (id,profile_id,title,description,category,tags,audio_key,mime_type,duration_sec,file_size,peaks,play_count,status,created_at,updated_at) VALUES (` +
        `'${clipId}','${profileId}','${esc(idea.title)}','${esc(`${actor.name} — ${idea.category.toLowerCase()} demo.`)}','${idea.category}',` +
        `'${esc(JSON.stringify(idea.tags))}','${tone.key}','audio/wav',${tone.durationSec},${tone.fileSize},` +
        `'${esc(JSON.stringify(tone.peaks))}',${playCount},'ready',${createdAt},${createdAt});`,
    );
  }
});

// Re-inserted seed clips fire the delete trigger; their files are still valid.
statements.push("DELETE FROM clip_audio_cleanup WHERE audio_key LIKE 'clips/seed/%';");

// 3. Apply.
const db = openDatabase();
runMigrations(db);
db.transaction(() => {
  for (const statement of statements) db.exec(statement);
})();
db.close();

console.log(
  `Seed applied: ${actors.length} actors, ${actors.length * 3} clips, ${jobs.length} jobs, ${tones.length} tones.`,
);
