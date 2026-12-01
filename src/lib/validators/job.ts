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

const deadline = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value),
    "Use a YYYY-MM-DD date",
  )
  .refine(
    (value) => value === "" || value >= new Date().toISOString().slice(0, 10),
    "Choose today or a later date",
  )
  .transform((value) => (value === "" ? null : value))
  .optional();

export const jobSchema = z
  .object({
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
    deadline,
    tags,
  })
  .refine(
    (value) =>
      value.budgetMin == null ||
      value.budgetMax == null ||
      value.budgetMin <= value.budgetMax,
    { message: "Minimum budget cannot exceed the maximum", path: ["budgetMax"] },
  );

export type JobInput = z.infer<typeof jobSchema>;
