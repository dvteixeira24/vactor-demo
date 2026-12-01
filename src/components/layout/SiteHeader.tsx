import { Button } from "@/components/ui/button";
import Link from "next/link";
import { AudioLines } from "lucide-react";
import { getSession } from "@/lib/session";
import { SignOutButton } from "@/components/auth/SignOutButton";

export async function SiteHeader() {
  const session = await getSession();

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between gap-6">
        <Link
          href="/"
          className="flex items-center gap-2 font-heading text-xl font-semibold tracking-tight text-foreground"
        >
          <AudioLines className="size-5 text-primary" aria-hidden />
          Vactor
        </Link>

        <nav
          className="hidden items-center gap-1 text-sm sm:flex"
          aria-label="Primary"
        >
          <Button asChild size="lg" variant="ghost">
            <Link href="/actors">Actors</Link>
          </Button>
          <Button asChild size="lg" variant="ghost">
            <Link href="/jobs">Jobs</Link>
          </Button>
        </nav>

        <div className="flex items-center gap-2">
          {session ? (
            <>
              <Button asChild size="lg" variant="ghost">
                <Link href="/dashboard">Dashboard</Link>
              </Button>
              <SignOutButton />
            </>
          ) : (
            <>
              <Button asChild size="lg" variant="ghost">
                <Link href="/login">Sign in</Link>
              </Button>
              <Button asChild size="lg">
                <Link href="/signup">Get started</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
