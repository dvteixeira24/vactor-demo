/** Reads a single non-empty string from Next.js `searchParams`. */
export function one(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  return undefined;
}
