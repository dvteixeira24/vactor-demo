import { getSqlite } from "@/db";
import { audioUsage, expireAudioAttempts, listAudioAttempts } from "@/db/audio-budget";
import { getOrCreateProfile } from "@/lib/profiles";
import { requireUser } from "@/lib/session";
import { UploadForm } from "@/components/clips/UploadForm";
import { AudioUsageSummary } from "@/components/clips/AudioUsageSummary";
import { UploadAttemptRow } from "@/components/clips/UploadAttemptRow";

export const metadata = { title: "Upload a clip" };

export default async function NewClipPage() {
  const user = await requireUser("/dashboard/clips/new");
  const profile = await getOrCreateProfile(user.id, user.name);
  const sqlite = await getSqlite();
  await expireAudioAttempts(sqlite, profile.id);
  const usage = await audioUsage(sqlite, profile.id);
  const attempts = await listAudioAttempts(sqlite, profile.id);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Upload a clip
        </h1>
        <p className="text-muted-foreground">
          Each profile holds up to 3 hours of audio across 20 clips. We encode
          every upload to Ogg Opus and measure its duration and waveform on the
          server before saving; the preview here is only a quick check.
        </p>
      </header>

      <AudioUsageSummary usage={usage} />

      {attempts.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Unfinished uploads">
          <h2 className="font-medium text-foreground">Unfinished uploads</h2>
          <ul className="flex flex-col gap-2">
            {attempts.map((attempt) => (
              <UploadAttemptRow key={attempt.id} attempt={attempt} />
            ))}
          </ul>
        </section>
      )}

      <UploadForm remainingSec={usage.remainingMs / 1000} />
    </div>
  );
}
