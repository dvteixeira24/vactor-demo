import { expect, test, vi } from "vitest";
import { putObject } from "@/lib/storage";

vi.mock("@/lib/session", () => ({
  requireUser: async () => ({
    id: "image-user",
    name: "Image User",
    email: "image@example.test",
  }),
}));

const { setProfileImage } = await import("./profile");

test("rejects an image key that is not a stored image", async () => {
  await expect(
    setProfileImage("avatar", "avatars/image-user/missing.png"),
  ).resolves.toEqual({ ok: false, error: "Invalid image key." });

  const notAnImage = "avatars/image-user/evil.svg";
  await putObject(notAnImage, "<svg/>", "image/svg+xml");
  await expect(setProfileImage("avatar", notAnImage)).resolves.toEqual({
    ok: false,
    error: "Invalid image key.",
  });
});
