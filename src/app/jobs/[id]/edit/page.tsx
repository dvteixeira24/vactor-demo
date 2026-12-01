import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db";
import { getJobForOwner } from "@/db/queries";
import { requireUser } from "@/lib/session";
import { JobForm } from "@/components/jobs/JobForm";

export const metadata: Metadata = { title: "Edit job" };

export default async function EditJobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser(`/jobs/${id}/edit`);
  const db = await getDb();
  const job = await getJobForOwner(db, id, user.id);
  if (!job) notFound();

  return (
    <div className="container-page py-12">
      <Link
        href={`/jobs/${job.id}`}
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← Back to job
      </Link>
      <header className="mb-8 mt-6 flex flex-col gap-2">
        <h1 className="font-heading text-4xl font-semibold tracking-tight">
          Edit job
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          Changes are live immediately. Offers already received stay in your
          inbox.
        </p>
      </header>
      <JobForm
        jobId={job.id}
        initial={{
          title: job.title,
          description: job.description,
          category: job.category,
          budgetMin: job.budgetMin,
          budgetMax: job.budgetMax,
          rateType: job.rateType,
          currency: job.currency,
          locationType: job.locationType,
          deadline: job.deadline,
          tags: job.tags,
        }}
      />
    </div>
  );
}
