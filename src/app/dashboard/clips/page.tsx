import Link from "next/link";
import { getD1, getDb } from "@/db";
import { getOrCreateProfile } from "@/lib/profiles";
import { listClipsForProfile } from "@/db/queries";
import { audioUsage, expireAudioAttempts, listAudioAttempts } from "@/db/audio-budget";
import { flushAudioCleanup } from "@/lib/audio-cleanup";
import { requireUser } from "@/lib/session";
import { AudioUsageSummary } from "@/components/clips/AudioUsageSummary";
import { ManageClipRow } from "@/components/clips/ManageClipRow";
import { UploadAttemptRow } from "@/components/clips/UploadAttemptRow";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Clips" };

export default async function ClipsPage() {
  const user = await requireUser("/dashboard/clips");
  const profile = await getOrCreateProfile(user.id, user.name);
  const db = await getDb();
  const d1 = await getD1();
  await expireAudioAttempts(d1, profile.id);
  await flushAudioCleanup(d1).catch(() => undefined);
  const usage = await audioUsage(d1, profile.id);
  const attempts = await listAudioAttempts(d1, profile.id);
  const clips = await listClipsForProfile(db, profile.id);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            Demo clips
          </h1>
          <p className="text-muted">
            Your portfolio — {clips.length}{" "}
            {clips.length === 1 ? "clip" : "clips"}.
          </p>
        </div>
        <Link
          href="/dashboard/clips/new"
          className="rounded-pill bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-soft"
        >
          Upload a clip
        </Link>
      </header>

      <AudioUsageSummary usage={usage} />

      {attempts.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="Unfinished uploads">
          <h2 className="font-medium text-ink">Unfinished uploads</h2>
          <ul className="flex flex-col gap-2">
            {attempts.map((attempt) => (
              <UploadAttemptRow key={attempt.id} attempt={attempt} />
            ))}
          </ul>
        </section>
      )}

      {clips.length === 0 ? (
        <EmptyState
          title="No clips yet"
          description="Upload your first demo to start building your portfolio."
          action={
            <Link
              href="/dashboard/clips/new"
              className="rounded-pill bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-soft"
            >
              Upload your first clip
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {clips.map((clip) => (
            <ManageClipRow key={clip.id} clip={clip} />
          ))}
        </ul>
      )}
    </div>
  );
}
