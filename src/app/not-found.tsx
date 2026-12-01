import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container-page flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <Badge variant="outline">404</Badge>
      <h1 className="font-heading text-4xl font-semibold tracking-tight">
        We couldn&apos;t find that
      </h1>
      <p className="max-w-md text-muted-foreground">
        The page you&apos;re looking for doesn&apos;t exist, or the actor or job
        has been removed.
      </p>
      <div className="flex gap-3">
        <Button asChild size="lg">
          <Link href="/">Back home</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/actors">Browse actors</Link>
        </Button>
      </div>
    </div>
  );
}
