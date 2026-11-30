/**
 * Sanitises a post-login redirect target: only a path on this site is allowed.
 * `//host` and `/\host` are protocol-relative URLs, so both are rejected.
 */
export function safeCallbackUrl(value: string | null | undefined): string {
  if (value && /^\/(?![/\\])/.test(value)) return value;
  return "/dashboard";
}
