import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq, like } from "drizzle-orm";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { authEnv } from "./env";
import { sendAuthMail } from "./mail";
import { isPublicProviderEmail, normalizeEmail, publicProviderNames } from "./providers";

/** Builds a Better Auth instance over the SQLite file. */
export async function createAuth() {
  const db = await getDb();
  const env = authEnv();
  const baseURL = new URL(env.BETTER_AUTH_URL).origin;

  function sendQuietly(kind: Parameters<typeof sendAuthMail>[1]) {
    return async (data: Parameters<typeof sendAuthMail>[2]) => {
      // Node has no waitUntil: let the send settle on its own, but always log a failure.
      void sendAuthMail(env, kind, data).catch((error: unknown) => {
        console.error(`Vactor ${kind} email failed:`, error instanceof Error ? error.message : String(error));
      });
    };
  }

  function sendVerification(data: Parameters<typeof sendAuthMail>[2]) {
    return sendAuthMail(env, "verify", data).catch(() => {
      throw new APIError("SERVICE_UNAVAILABLE", {
        code: "EMAIL_DELIVERY_UNAVAILABLE",
        message: "We couldn't send the verification email. Try again later.",
      });
    });
  }

  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins: [baseURL, "https://vactor.d99.xyz", "https://vactor.dvt24.workers.dev"],
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
      },
    }),
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      requireEmailVerification: true,
      minPasswordLength: 8,
      sendResetPassword: sendQuietly("reset"),
      onPasswordReset: async ({ user }) => {
        // Other unused reset links must stop working once a password changes.
        await db.delete(schema.verification).where(and(
          eq(schema.verification.value, user.id),
          like(schema.verification.identifier, "reset-password:%"),
        ));
      },
      resetPasswordTokenExpiresIn: 30 * 60,
      revokeSessionsOnPasswordReset: true,
    },
    emailVerification: {
      // The HTTP handler sends after sign-up so a delivery failure can return 503.
      sendOnSignUp: false,
      expiresIn: 60 * 60,
      autoSignInAfterVerification: false,
      sendVerificationEmail: sendVerification,
      beforeEmailVerification: async (user) => {
        // Legacy unverified accounts may still have cookies from before verification was required.
        await db.delete(schema.session).where(eq(schema.session.userId, user.id));
      },
    },
    hooks: {
      before: createAuthMiddleware(async ({ path, body }) => {
        // New registrations only: existing accounts can verify an address outside the allowlist.
        if (path !== "/sign-up/email" || typeof body?.email !== "string") return;
        const email = normalizeEmail(body.email);
        if (!isPublicProviderEmail(email)) {
          throw new APIError("BAD_REQUEST", {
            code: "PUBLIC_EMAIL_REQUIRED",
            message: `Use an email address from one of these providers: ${publicProviderNames}.`,
          });
        }
        return { context: { body: { ...body, email } } };
      }),
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-up/email": { window: 900, max: 5 },
        "/sign-in/email": { window: 60, max: 10 },
        "/send-verification-email": { window: 60, max: 1 },
        "/request-password-reset": { window: 900, max: 3 },
        "/reset-password": { window: 900, max: 5 },
      },
    },
    advanced: {
      database: { generateId: () => crypto.randomUUID() },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
  });
}

export type Auth = Awaited<ReturnType<typeof createAuth>>;
