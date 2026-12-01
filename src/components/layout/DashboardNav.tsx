"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";

const links = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/profile", label: "Profile" },
  { href: "/dashboard/clips", label: "Clips" },
  { href: "/dashboard/offers", label: "Offers" },
  { href: "/dashboard/settings", label: "Settings" },
];

export function DashboardNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Dashboard" className="flex flex-wrap gap-1 lg:flex-col">
      {links.map((link) => {
        const active = pathname === link.href;
        return (
          <Button
            key={link.href}
            asChild
            variant={active ? "secondary" : "ghost"}
            className="justify-start"
          >
            <Link href={link.href} aria-current={active ? "page" : undefined}>
              {link.label}
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}
