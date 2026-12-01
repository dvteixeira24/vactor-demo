"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <Badge variant="outline">Error</Badge>
      <h1 className="font-heading text-3xl font-semibold tracking-tight">
        Something went wrong
      </h1>
      <p className="max-w-md text-muted-foreground">
        An unexpected error occurred while rendering this page. You can try
        again.
      </p>
      <Button size="lg" type="button" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
