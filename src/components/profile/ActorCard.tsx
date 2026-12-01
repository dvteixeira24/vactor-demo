import Link from "next/link";
import { MapPin, Mic2 } from "lucide-react";
import { Avatar } from "@/components/profile/Avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { mediaUrl } from "@/lib/media";
import type { ActorListItem } from "@/db/queries";

export function ActorCard({ actor }: { actor: ActorListItem }) {
  return (
    <Card asChild className="gap-4 p-5 transition-shadow hover:shadow-lg">
      <Link href={`/actors/${actor.handle}`}>
        <div className="flex items-center gap-3">
          <Avatar
            name={actor.displayName}
            src={mediaUrl(actor.avatarKey)}
            size={48}
          />
          <div className="min-w-0">
            <p className="truncate font-medium">{actor.displayName}</p>
            <p className="truncate text-xs text-muted-foreground">
              @{actor.handle}
            </p>
          </div>
        </div>

        {actor.tagline && (
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {actor.tagline}
          </p>
        )}

        {actor.voiceTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {actor.voiceTags.slice(0, 3).map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </div>
        )}

        <div className="mt-auto flex flex-col gap-3">
          <Separator />
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Mic2 className="size-3.5" aria-hidden />
              {actor.clipCount} {actor.clipCount === 1 ? "clip" : "clips"}
            </span>
            {actor.location && (
              <span className="inline-flex items-center gap-1 truncate">
                <MapPin className="size-3.5" aria-hidden />
                {actor.location}
              </span>
            )}
          </div>
        </div>
      </Link>
    </Card>
  );
}
