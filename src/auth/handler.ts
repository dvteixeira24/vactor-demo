import { authEnv } from "./env";
import { createAuth } from "./index";
import { isMailConfigured } from "./mail";
import { normalizeEmail } from "./providers";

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
  const env = authEnv();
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
    // The account exists: keep the successful sign-up and flag the email so the
    // client goes to the verification screen, where the user can resend it.
    const payload = (await response.clone().json().catch(() => null)) as Record<string, unknown> | null;
    if (!payload) return response;
    const headers = new Headers(response.headers);
    headers.set("content-type", "application/json");
    return new Response(JSON.stringify({ ...payload, emailDelivery: "failed" }), {
      status: response.status,
      headers,
    });
  }
}
