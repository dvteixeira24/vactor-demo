import Link from "next/link";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatBudget } from "@/lib/jobs";
import { formatRateType } from "@/lib/taxonomy";
import type { Job } from "@/db/schema";

export function JobCard({ job }: { job: Job }) {
  return (
    <Card asChild className="gap-3 p-5 transition-shadow hover:shadow-lg">
      <Link href={`/jobs/${job.id}`}>
        <div className="flex items-center justify-between gap-3">
          <Badge variant="secondary">{job.category}</Badge>
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden />
            {job.locationType === "remote" ? "Remote" : "On-site"}
          </span>
        </div>

        <h3 className="font-medium">{job.title}</h3>
        <p className="text-sm text-muted-foreground">{job.clientName}</p>

        <div className="mt-auto flex items-baseline gap-1.5 border-t border-border pt-3">
          <span className="text-sm font-medium text-foreground">
            {formatBudget(job)}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatRateType(job.rateType)}
          </span>
        </div>
      </Link>
    </Card>
  );
}
