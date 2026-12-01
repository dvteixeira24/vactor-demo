type BudgetJob = {
  currency: string;
  budgetMin: number | null;
  budgetMax: number | null;
};

/** Human-readable budget line for a job, tolerant of partial data. */
export function formatBudget(job: BudgetJob): string {
  const { currency, budgetMin, budgetMax } = job;
  if (budgetMin != null && budgetMax != null) {
    return `${currency} ${budgetMin}–${budgetMax}`;
  }
  if (budgetMin != null) return `From ${currency} ${budgetMin}`;
  if (budgetMax != null) return `Up to ${currency} ${budgetMax}`;
  return "Budget TBD";
}

/**
 * Formats a date-only deadline the same in every time zone. The value is a
 * `YYYY-MM-DD` string; formatting it in UTC avoids slipping a day west of
 * Greenwich.
 */
export function formatDeadline(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** True when a date-only deadline is before today (UTC). */
export function isPastDeadline(
  deadline: string | null | undefined,
  now = new Date(),
): boolean {
  if (!deadline) return false;
  const date = deadline.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  return date < now.toISOString().slice(0, 10);
}
