import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createAuth } from "@/auth";
import { safeCallbackUrl } from "./redirects";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
};

export type Session = {
  user: SessionUser & { emailVerified: boolean };
  session: { id: string; expiresAt: Date };
} | null;

async function readSession(): Promise<Session> {
  const requestHeaders = await headers();
  const auth = await createAuth();
  return auth.api.getSession({ headers: requestHeaders });
}

/** Unverified legacy sessions cannot use signed-in UI or APIs. */
export async function getSession(): Promise<Session> {
  const session = await readSession();
  return session?.user.emailVerified ? session : null;
}

/** Auth screens (sign in, join) are pointless once already signed in. */
export async function redirectIfAuthenticated(callbackUrl?: string | null): Promise<void> {
  if (await getSession()) redirect(safeCallbackUrl(callbackUrl));
}

export async function requireUser(callbackUrl = "/dashboard"): Promise<SessionUser> {
  const session = await readSession();
  const next = encodeURIComponent(safeCallbackUrl(callbackUrl));
  if (!session) redirect(`/login?callbackUrl=${next}`);
  if (!session.user.emailVerified) redirect(`/verify-email?callbackUrl=${next}`);
  return session.user;
}
