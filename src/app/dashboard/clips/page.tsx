import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  EmptyContent,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { getSqlite, getDb } from "@/db";
import { getOrCreateProfile } from "@/lib/profiles";
import { listClipsForProfile } from "@/db/queries";
import { audioUsage, expireAudioAttempts, listAudioAttempts } from "@/db/audio-budget";
import { flushAudioCleanup } from "@/lib/audio-cleanup";
import { requireUser } from "@/lib/session";
import { AudioUsageSummary } from "@/components/clips/AudioUsageSummary";
import { ManageClipRow } from "@/components/clips/ManageClipRow";
import { UploadAttemptRow } from "@/components/clips/UploadAttemptRow";

export const metadata = { title: "Clips" };

export default async function ClipsPage() {
  const user = await requireUser("/dashboard/clips");
  const profile = await getOrCreateProfile(user.id, user.name);
  const db = await getDb();
  const sqlite = await getSqlite();
  await expireAudioAttempts(sqlite, profile.id);
  await flushAudioCleanup(sqlite).catch(() => undefined);
  const usage = await audioUsage(sqlite, profile.id);
  const attempts = await listAudioAttempts(sqlite, profile.id);
  const clips = await listClipsForProfile(db, profile.id);

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-3xl font-semibold tracking-tight">
            Demo clips
          </h1>
          <p className="text-muted-foreground">
            Your portfolio — {clips.length}{" "}
            {clips.length === 1 ? "clip" : "clips"}.
          </p>
        </div>
        <Button asChild size="lg">
          <Link href="/dashboard/clips/new">Upload a clip</Link>
        </Button>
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

      {clips.length === 0 ? (
        <Empty className="border border-dashed border-input">
          <EmptyHeader>
            <EmptyTitle>No clips yet</EmptyTitle>
            <EmptyDescription>
              Upload your first demo to start building your portfolio.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild size="lg">
              <Link href="/dashboard/clips/new">Upload your first clip</Link>
            </Button>
          </EmptyContent>
        </Empty>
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
