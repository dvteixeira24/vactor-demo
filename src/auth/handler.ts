import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth } from "./index";
import { isMailConfigured } from "./mail";
import { normalizeEmail } from "./providers";

const MAIL_ERROR = "We couldn't send the email. Try again later.";
const CONFIG_ERROR = "Email delivery is not configured. No verification email was sent.";

function failure(message: string) {
  return Response.json({ code: "EMAIL_DELIVERY_UNAVAILABLE", message }, { status: 503 });
}

async function signUpBody(request: Request) {
  const body = request.clone();
  if (body.headers.get("content-type")?.includes("application/json")) {
    return body.json().catch(() => null) as Promise<{ email?: unknown; callbackURL?: unknown } | null>;
  }
  return Object.fromEntries(await body.formData().catch(() => new FormData()));
}

export async function handleAuthRequest(request: Request) {
  const { env } = await getCloudflareContext({ async: true });
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "");
  const verifiesEmail = request.method === "POST" && ["/sign-up/email", "/send-verification-email"].includes(path);
  if (verifiesEmail && !isMailConfigured(env)) return failure(CONFIG_ERROR);

  const auth = await createAuth();
  if (request.method !== "POST" || path !== "/sign-up/email") return auth.handler(request);

  const body = await signUpBody(request);
  const response = await auth.handler(request);
  if (!response.ok || typeof body?.email !== "string") return response;
  try {
    // Better Auth swallows sign-up callback errors, so send after the response is built.
    await auth.api.sendVerificationEmail({
      body: { email: normalizeEmail(body.email), callbackURL: typeof body.callbackURL === "string" ? body.callbackURL : undefined },
      headers: request.headers,
    });
    return response;
  } catch (error) {
    console.error("Vactor sign-up verification email failed:", error instanceof Error ? error.message : String(error));
    return failure(MAIL_ERROR);
  }
}
