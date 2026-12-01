import { cn } from "@/lib/utils";
import {
  Avatar as AvatarRoot,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function Avatar({
  name,
  src,
  size = 40,
  className,
}: {
  name: string;
  src?: string;
  size?: number;
  className?: string;
}) {
  return (
    <AvatarRoot
      style={{ width: size, height: size }}
      aria-hidden
      className={cn("shrink-0", className)}
    >
      {src && <AvatarImage src={src} alt="" className="object-cover" />}
      <AvatarFallback style={{ fontSize: Math.max(11, size * 0.36) }}>
        {initials(name) || "?"}
      </AvatarFallback>
    </AvatarRoot>
  );
}
