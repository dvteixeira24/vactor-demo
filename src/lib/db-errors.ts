/**
 * True when an error (possibly wrapped by Drizzle) is a `profiles.handle`
 * uniqueness conflict. Drizzle keeps the driver text on `cause`, not `message`.
 */
export function isHandleConflict(error: unknown): boolean {
  let current = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const message =
      typeof current === "string"
        ? current
        : typeof current === "object" && "message" in current
          ? String((current as { message: unknown }).message)
          : "";
    if (/UNIQUE constraint failed: profiles\.handle/i.test(message)) {
      return true;
    }
    current =
      typeof current === "object" && current !== null && "cause" in current
        ? (current as { cause?: unknown }).cause
        : undefined;
  }
  return false;
}
