"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { createJob, updateJob } from "@/app/actions/jobs";
import { CATEGORIES, RATE_TYPES } from "@/lib/taxonomy";
import { CURRENCIES } from "@/lib/validators/offer";

export type JobFormValues = {
  title: string;
  description: string;
  category: string;
  budgetMin: number | null;
  budgetMax: number | null;
  rateType: string;
  currency: string;
  locationType: string;
  deadline: string | null;
  tags: string[];
};

const empty: JobFormValues = {
  title: "",
  description: "",
  category: CATEGORIES[0],
  budgetMin: null,
  budgetMax: null,
  rateType: "fixed",
  currency: "USD",
  locationType: "remote",
  deadline: null,
  tags: [],
};

const rateLabel = (rateType: string) =>
  rateType === "fixed" ? "Fixed" : rateType === "hourly" ? "Per hour" : "Per word";

export function JobForm({
  jobId,
  initial,
}: {
  jobId?: string;
  initial?: JobFormValues;
}) {
  const start = initial ?? empty;
  const router = useRouter();
  const [values, setValues] = useState({
    title: start.title,
    description: start.description,
    category: start.category,
    budgetMin: start.budgetMin == null ? "" : String(start.budgetMin),
    budgetMax: start.budgetMax == null ? "" : String(start.budgetMax),
    rateType: start.rateType,
    currency: start.currency,
    locationType: start.locationType,
    deadline: start.deadline ?? "",
    tags: start.tags.join(", "),
  });
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const set = (field: keyof typeof values, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setFieldErrors({});
    startTransition(async () => {
      const input = {
        ...values,
        budgetMin: values.budgetMin,
        budgetMax: values.budgetMax,
        tags: values.tags,
      };
      const result = jobId
        ? await updateJob(jobId, input)
        : await createJob(input);
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      router.push(`/jobs/${result.jobId}`);
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-5" noValidate>
      <Field data-invalid={Boolean(fieldErrors.title)}>
        <FieldLabel htmlFor="title">Job title</FieldLabel>
        <Input
          id="title"
          value={values.title}
          onChange={(event) => set("title", event.target.value)}
          placeholder="Warm narrator for a 30-second brand spot"
          aria-invalid={Boolean(fieldErrors.title)}
          required
        />
        <FieldError>{fieldErrors.title}</FieldError>
      </Field>

      <Field data-invalid={Boolean(fieldErrors.description)}>
        <FieldLabel htmlFor="description">Description</FieldLabel>
        <Textarea
          id="description"
          rows={7}
          value={values.description}
          onChange={(event) => set("description", event.target.value)}
          placeholder="Describe the script, tone, audience, usage, and what you need from the actor."
          aria-invalid={Boolean(fieldErrors.description)}
          required
        />
        <FieldDescription>
          Include the script length, usage, and any audition instructions.
        </FieldDescription>
        <FieldError>{fieldErrors.description}</FieldError>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={Boolean(fieldErrors.category)}>
          <FieldLabel htmlFor="category">Category</FieldLabel>
          <NativeSelect
            id="category"
            value={values.category}
            onChange={(event) => set("category", event.target.value)}
          >
            {CATEGORIES.map((category) => (
              <NativeSelectOption key={category} value={category}>
                {category}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError>{fieldErrors.category}</FieldError>
        </Field>

        <Field data-invalid={Boolean(fieldErrors.locationType)}>
          <FieldLabel htmlFor="locationType">Location</FieldLabel>
          <NativeSelect
            id="locationType"
            value={values.locationType}
            onChange={(event) => set("locationType", event.target.value)}
          >
            <NativeSelectOption value="remote">Remote</NativeSelectOption>
            <NativeSelectOption value="onsite">On-site</NativeSelectOption>
          </NativeSelect>
          <FieldError>{fieldErrors.locationType}</FieldError>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={Boolean(fieldErrors.budgetMin)}>
          <FieldLabel htmlFor="budgetMin">Budget from</FieldLabel>
          <Input
            id="budgetMin"
            type="number"
            min={1}
            value={values.budgetMin}
            onChange={(event) => set("budgetMin", event.target.value)}
            placeholder="250"
            aria-invalid={Boolean(fieldErrors.budgetMin)}
          />
          <FieldError>{fieldErrors.budgetMin}</FieldError>
        </Field>

        <Field data-invalid={Boolean(fieldErrors.budgetMax)}>
          <FieldLabel htmlFor="budgetMax">Budget to</FieldLabel>
          <Input
            id="budgetMax"
            type="number"
            min={1}
            value={values.budgetMax}
            onChange={(event) => set("budgetMax", event.target.value)}
            placeholder="600"
            aria-invalid={Boolean(fieldErrors.budgetMax)}
          />
          <FieldError>{fieldErrors.budgetMax}</FieldError>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field data-invalid={Boolean(fieldErrors.rateType)}>
          <FieldLabel htmlFor="rateType">Rate basis</FieldLabel>
          <NativeSelect
            id="rateType"
            value={values.rateType}
            onChange={(event) => set("rateType", event.target.value)}
          >
            {RATE_TYPES.map((rateType) => (
              <NativeSelectOption key={rateType} value={rateType}>
                {rateLabel(rateType)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError>{fieldErrors.rateType}</FieldError>
        </Field>

        <Field data-invalid={Boolean(fieldErrors.currency)}>
          <FieldLabel htmlFor="currency">Currency</FieldLabel>
          <NativeSelect
            id="currency"
            value={values.currency}
            onChange={(event) => set("currency", event.target.value)}
          >
            {CURRENCIES.map((currency) => (
              <NativeSelectOption key={currency} value={currency}>
                {currency}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError>{fieldErrors.currency}</FieldError>
        </Field>
      </div>

      <Field data-invalid={Boolean(fieldErrors.deadline)}>
        <FieldLabel htmlFor="deadline">Deadline (optional)</FieldLabel>
        <Input
          id="deadline"
          type="date"
          min={new Date().toISOString().slice(0, 10)}
          value={values.deadline}
          onChange={(event) => set("deadline", event.target.value)}
          aria-invalid={Boolean(fieldErrors.deadline)}
        />
        <FieldError>{fieldErrors.deadline}</FieldError>
      </Field>

      <Field data-invalid={Boolean(fieldErrors.tags)}>
        <FieldLabel htmlFor="tags">Tags (optional)</FieldLabel>
        <Input
          id="tags"
          value={values.tags}
          onChange={(event) => set("tags", event.target.value)}
          placeholder="Warm, Conversational, English (US)"
          aria-invalid={Boolean(fieldErrors.tags)}
        />
        <FieldDescription>Comma-separated, up to 10.</FieldDescription>
        <FieldError>{fieldErrors.tags}</FieldError>
      </Field>

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button size="lg" type="submit" disabled={pending}>
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Save className="size-4" aria-hidden />
          )}
          {jobId ? "Save changes" : "Post job"}
        </Button>
      </div>
    </form>
  );
}
