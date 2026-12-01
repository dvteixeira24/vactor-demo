"use client";

import { Field, FieldLabel } from "@/components/ui/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { submitOffer } from "@/app/actions/offers";
import { CURRENCIES } from "@/lib/validators/offer";
import { RATE_TYPES } from "@/lib/taxonomy";
import type { Offer } from "@/db/schema";

export function OfferForm({
  jobId,
  initial,
}: {
  jobId: string;
  initial: Offer | null;
}) {
  const router = useRouter();
  const [rateAmount, setRateAmount] = useState(
    initial ? String(initial.rateAmount) : "",
  );
  const [rateType, setRateType] = useState<string>(
    initial?.rateType ?? "fixed",
  );
  const [currency, setCurrency] = useState<string>(initial?.currency ?? "USD");
  const [message, setMessage] = useState(initial?.message ?? "");
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setStatus(null);
    startTransition(async () => {
      const result = await submitOffer({
        jobId,
        rateAmount,
        rateType,
        currency,
        message,
      });
      setStatus(
        result.ok
          ? { ok: true, msg: result.message }
          : { ok: false, msg: result.error },
      );
      if (result.ok) router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex gap-2">
        <Field className="gap-2 flex-[2]">
          <FieldLabel htmlFor="your-rate">Your rate</FieldLabel>
          <Input
            id="your-rate"
            type="number"
            min={1}
            value={rateAmount}
            onChange={(e) => setRateAmount(e.target.value)}
            placeholder="450"
            required
          />
        </Field>
        <Field className="gap-2 flex-1">
          <FieldLabel htmlFor="currency">Currency</FieldLabel>
          <NativeSelect
            id="currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {CURRENCIES.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {c}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
      </div>

      <Field className="gap-2">
        <FieldLabel htmlFor="basis">Basis</FieldLabel>
        <NativeSelect
          id="basis"
          value={rateType}
          onChange={(e) => setRateType(e.target.value)}
        >
          {RATE_TYPES.map((t) => (
            <NativeSelectOption key={t} value={t}>
              {t === "fixed"
                ? "Fixed"
                : t === "hourly"
                  ? "Per hour"
                  : "Per word"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </Field>

      <Field className="gap-2">
        <FieldLabel htmlFor="message">Message</FieldLabel>
        <Textarea
          id="message"
          rows={4}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Tell them why you're a fit and link a relevant clip."
        />
      </Field>

      {status && (
        <p
          role="status"
          className={
            status.ok
              ? "rounded-lg bg-success-soft px-3 py-2 text-sm text-foreground"
              : "rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          }
        >
          {status.msg}
        </p>
      )}

      <Button size="lg" type="submit" disabled={pending}>
        {pending ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Check className="size-4" aria-hidden />
        )}
        {initial ? "Update offer" : "Submit offer"}
      </Button>
    </form>
  );
}
