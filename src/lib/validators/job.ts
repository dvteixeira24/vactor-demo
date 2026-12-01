import { z } from "zod";
import { CATEGORIES, RATE_TYPES } from "@/lib/taxonomy";
import { CURRENCIES } from "./offer";

const optionalBudget = z.preprocess(
  (value) => (value === "" || value == null ? undefined : value),
  z.coerce
    .number()
    .int("Enter a whole number")
    .min(1, "Budget must be at least 1")
    .max(10_000_000)
    .optional(),
);

const tags = z.preprocess(
  (value) =>
    Array.isArray(value)
      ? value
      : typeof value === "string"
        ? value
            .split(",")
            .map((tag) => tag.trim())
            .filter(Boolean)
        : value,
  z.array(z.string().trim().min(1).max(30)).max(10).default([]),
);

const deadlineValue = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value),
    "Use a YYYY-MM-DD date",
  )
  .transform((value) => (value === "" ? null : value))
  .optional();

const futureDeadline = deadlineValue.refine(
  (value) => value == null || value >= new Date().toISOString().slice(0, 10),
  "Choose today or a later date",
);

const jobFields = {
  title: z
    .string()
    .trim()
    .min(4, "Title must be at least 4 characters")
    .max(120),
  description: z
    .string()
    .trim()
    .min(30, "Describe the role in at least 30 characters")
    .max(4000),
  category: z.enum(CATEGORIES),
  budgetMin: optionalBudget,
  budgetMax: optionalBudget,
  rateType: z.enum(RATE_TYPES),
  currency: z.enum(CURRENCIES).default("USD"),
  locationType: z.enum(["remote", "onsite"]).default("remote"),
  tags,
};

const budgetRange = {
  message: "Minimum budget cannot exceed the maximum",
  path: ["budgetMax"],
};

const budgetIsOrdered = (value: {
  budgetMin?: number;
  budgetMax?: number;
}) =>
  value.budgetMin == null ||
  value.budgetMax == null ||
  value.budgetMin <= value.budgetMax;

/** New posts must pick a deadline today or later. */
export const jobSchema = z
  .object({ ...jobFields, deadline: futureDeadline })
  .refine(budgetIsOrdered, budgetRange);

/**
 * Edits accept the stored deadline so an expired post can be fixed without
 * silently reviving it; the domain still refuses a different past date.
 */
export const jobUpdateSchema = z
  .object({ ...jobFields, deadline: deadlineValue })
  .refine(budgetIsOrdered, budgetRange);

export type JobInput = z.infer<typeof jobSchema>;
