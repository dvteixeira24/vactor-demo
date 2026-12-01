"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";

const links = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/profile", label: "Profile" },
  { href: "/dashboard/clips", label: "Clips" },
  { href: "/dashboard/jobs", label: "My jobs" },
  { href: "/dashboard/inbox", label: "Inbox" },
  { href: "/dashboard/offers", label: "Offers sent" },
  { href: "/dashboard/settings", label: "Settings" },
];

export function DashboardNav({ unreadOffers = 0 }: { unreadOffers?: number }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Dashboard" className="flex flex-wrap gap-1 lg:flex-col">
      {links.map((link) => {
        const active =
          pathname === link.href ||
          (link.href !== "/dashboard" && pathname.startsWith(`${link.href}/`));
        return (
          <Button
            key={link.href}
            asChild
            variant={active ? "secondary" : "ghost"}
            className="justify-start"
          >
            <Link href={link.href} aria-current={active ? "page" : undefined}>
              {link.label}
              {link.href === "/dashboard/inbox" && unreadOffers > 0 && (
                <span className="ml-1 rounded-3xl bg-primary px-1.5 text-xs tabular-nums text-primary-foreground">
                  {unreadOffers}
                </span>
              )}
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}
