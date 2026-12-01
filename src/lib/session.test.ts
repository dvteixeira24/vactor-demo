import { expect, it, vi } from "vitest";
import { getSession, redirectIfAuthenticated, requireUser } from "./session";

const { createAuth, readHeaders, readSession, redirect } = vi.hoisted(() => ({
  createAuth: vi.fn(),
  readHeaders: vi.fn(async () => new Headers()),
  readSession: vi.fn(),
  redirect: vi.fn((url: string): never => { throw new Error(url); }),
}));

vi.mock("@/auth", () => ({ createAuth }));
vi.mock("next/headers", () => ({ headers: readHeaders }));
vi.mock("next/navigation", () => ({ redirect }));
createAuth.mockResolvedValue({ api: { getSession: readSession } });

it("does not initialize auth without a live request", async () => {
  createAuth.mockClear();
  readHeaders.mockRejectedValueOnce(new Error("No live request"));
  await expect(getSession()).rejects.toThrow("No live request");
  expect(createAuth).not.toHaveBeenCalled();
});

it("treats legacy unverified sessions as signed out and redirects dashboard requests to resend", async () => {
  readSession.mockResolvedValue({ user: { emailVerified: false } });
  await expect(getSession()).resolves.toBeNull();
  await expect(requireUser("/dashboard/clips")).rejects.toThrow("/verify-email?callbackUrl=%2Fdashboard%2Fclips");
});

it("preserves normal signed-out and verified requests", async () => {
  readSession.mockResolvedValueOnce(null);
  await expect(requireUser()).rejects.toThrow("/login?callbackUrl=%2Fdashboard");
  const session = { user: { emailVerified: true } };
  readSession.mockResolvedValue(session);
  await expect(getSession()).resolves.toBe(session);
  await expect(requireUser()).resolves.toBe(session.user);
});

it("sends signed-in users away from auth screens to a safe callback target", async () => {
  readSession.mockResolvedValue({ user: { emailVerified: true } });
  await expect(redirectIfAuthenticated("/jobs/42")).rejects.toThrow("/jobs/42");
  await expect(redirectIfAuthenticated("//evil.example")).rejects.toThrow("/dashboard");
  readSession.mockResolvedValue(null);
  await expect(redirectIfAuthenticated()).resolves.toBeUndefined();
});
