/**
 * Sanitises a post-login redirect target: only a path on this site is allowed.
 * `//host` is a protocol-relative URL. Backslashes and control characters are
 * rejected too, because URL parsers turn `\\`, tabs and newlines into `/`.
 */
export function safeCallbackUrl(value: string | null | undefined): string {
  if (!value) return "/dashboard";
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return "/dashboard";
  if (!value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}
