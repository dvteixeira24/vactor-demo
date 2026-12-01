import Link from "next/link";
import { AudioLines } from "lucide-react";
import { Separator } from "@/components/ui/separator";

export function SiteFooter() {
  return (
    <footer className="mt-24 bg-card">
      <Separator />
      <div className="container-page flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 font-heading text-lg font-semibold tracking-tight">
          <AudioLines className="size-5 text-primary" aria-hidden />
          Vactor
        </div>
        <nav
          className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground"
          aria-label="Footer"
        >
          <Link href="/actors" className="hover:text-foreground">
            Actors
          </Link>
          <Link href="/jobs" className="hover:text-foreground">
            Jobs
          </Link>
          <Link href="/signup" className="hover:text-foreground">
            Join
          </Link>
          <Link href="/privacy" className="hover:text-foreground">
            Privacy Policy
          </Link>
          <Link href="/terms" className="hover:text-foreground">
            Terms of Service
          </Link>
        </nav>
        <p className="text-xs text-muted-foreground">
          Voice talent, demo clips, and open roles.
        </p>
      </div>
    </footer>
  );
}
