import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/session";
import { JobForm } from "@/components/jobs/JobForm";

export const metadata: Metadata = { title: "Post a job" };

export default async function NewJobPage() {
  await requireUser("/jobs/new");

  return (
    <div className="container-page py-12">
      <Link
        href="/jobs"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        ← All jobs
      </Link>
      <header className="mb-8 mt-6 flex flex-col gap-2">
        <h1 className="font-heading text-4xl font-semibold tracking-tight">
          Post a job
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          Describe the role and the rate. Verified members can send you offers
          straight away, and they appear in your inbox.
        </p>
      </header>
      <JobForm />
    </div>
  );
}
