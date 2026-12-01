import Link from "next/link";
import { CATEGORIES } from "@/lib/taxonomy";
import { filterHref } from "@/lib/search-params";
import { Button } from "@/components/ui/button";

export function CategoryChips({ active, query }: { active?: string; query?: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Chip href={filterHref("/", { q: query })} label="All" active={!active} />
      {CATEGORIES.map((category) => (
        <Chip
          key={category}
          href={filterHref("/", { q: query, category })}
          label={category}
          active={active === category}
        />
      ))}
    </div>
  );
}

function Chip({
  href,
  label,
  active,
}: {
  href: string;
  label: string;
  active: boolean;
}) {
  return (
    <Button asChild variant={active ? "default" : "outline"}>
      <Link href={href} aria-current={active ? "page" : undefined}>
        {label}
      </Link>
    </Button>
  );
}
