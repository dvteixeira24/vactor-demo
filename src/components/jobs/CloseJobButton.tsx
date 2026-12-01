"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { closeJob } from "@/app/actions/jobs";

export function CloseJobButton({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function onClick() {
    if (!window.confirm("Close this job? It will leave the public board.")) return;
    setError(null);
    startTransition(async () => {
      const result = await closeJob(jobId);
      if (!result.ok) {
        setError(result.error ?? "Could not close the job.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="destructive"
        onClick={onClick}
        disabled={pending}
      >
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        Close job
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
