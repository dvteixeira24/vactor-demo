import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Link from "next/link";
import { getDb } from "@/db";
import { getDashboardStats, getProfileByUserId } from "@/db/queries";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser("/dashboard");
  const db = await getDb();
  const profile = await getProfileByUserId(db, user.id);
  const stats = await getDashboardStats(db, user.id, profile?.id ?? null);

  const cards = [
    {
      label: "Demo clips",
      value: String(stats.clipCount),
      href: "/dashboard/clips",
      numeric: true,
    },
    {
      label: "Total plays",
      value: String(stats.totalPlays),
      href: "/dashboard/clips",
      numeric: true,
    },
    {
      label: "Offers sent",
      value: String(stats.offerCount),
      href: "/dashboard/offers",
      numeric: true,
    },
    {
      label: "Offers received",
      value: String(stats.offersReceived),
      href: "/dashboard/inbox",
      numeric: true,
    },
    {
      label: "Unread offers",
      value: String(stats.unreadOffers),
      href: "/dashboard/inbox",
      numeric: true,
    },
    {
      label: "Profile",
      value: profile?.isPublished ? "Published" : "Draft",
      href: "/dashboard/profile",
      numeric: false,
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Welcome, {user.name.split(" ")[0]}
        </h1>
        <p className="text-muted-foreground">
          Your profile, portfolio, and activity at a glance.
        </p>
      </header>

      {!profile?.isPublished && (
        <Card className="flex-row flex-wrap items-center justify-between gap-4 bg-accent p-5">
          <div>
            <p className="font-medium text-foreground">
              {profile
                ? "Your profile is still a draft"
                : "Create your profile"}
            </p>
            <p className="text-sm text-muted-foreground">
              Publish it to appear in the actor directory and clips feed.
            </p>
          </div>
          <Button asChild size="lg">
            <Link href="/dashboard/profile">
              {profile ? "Finish profile" : "Get started"}
            </Link>
          </Button>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Card
            key={card.label}
            asChild
            className="gap-0 p-5 transition-shadow hover:shadow-lg"
          >
            <Link href={card.href}>
              <p className="text-sm text-muted-foreground">{card.label}</p>
              <p
                className={
                  card.numeric
                    ? "mt-1 font-heading text-3xl font-semibold tabular-nums"
                    : "mt-1 font-heading text-xl font-semibold tracking-tight"
                }
              >
                {card.value}
              </p>
            </Link>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link href="/dashboard/clips/new">Upload a clip</Link>
        </Button>
        <Button asChild size="lg" variant="outline">
          <Link href="/jobs/new">Post a job</Link>
        </Button>
        <Button asChild size="lg" variant="ghost">
          <Link href="/jobs">Browse jobs</Link>
        </Button>
      </div>
    </div>
  );
}
