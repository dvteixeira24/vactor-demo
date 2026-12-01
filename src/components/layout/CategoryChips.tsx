import Link from "next/link";
import { CATEGORIES } from "@/lib/taxonomy";
import { Button } from "@/components/ui/button";

export function CategoryChips({ active }: { active?: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Chip href="/" label="All" active={!active} />
      {CATEGORIES.map((category) => (
        <Chip
          key={category}
          href={`/?category=${encodeURIComponent(category)}`}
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
