import { describe, expect, it } from "vitest";
import { isPublicProviderEmail, normalizeEmail } from "./providers";

describe("registration email providers", () => {
  it("normalizes case and surrounding whitespace", () => {
    expect(normalizeEmail("  Voice+test@GMAIL.COM \t")).toBe("voice+test@gmail.com");
    expect(isPublicProviderEmail("  Voice+test@GMAIL.COM \t")).toBe(true);
  });

  it.each([
    ["gmail.com", true], ["googlemail.com", true],
    ["outlook.com", true], ["hotmail.com", true], ["live.com", true], ["msn.com", true],
    ["yahoo.com", true], ["ymail.com", true], ["rocketmail.com", true],
    ["icloud.com", true], ["mac.com", true], ["me.com", true],
    ["aol.com", true], ["aim.com", true],
    ["proton.me", true], ["protonmail.com", true], ["protonmail.ch", true], ["pm.me", true],
    ["gmx.com", true], ["gmx.net", true], ["gmx.de", true],
    ["zoho.com", true], ["zohomail.com", true],
    ["yandex.com", true], ["yandex.ru", true], ["ya.ru", true],
    ["fastmail.com", true], ["fastmail.fm", true], ["fastmail.net", true],
    ["tuta.com", true], ["tuta.io", true], ["tutanota.com", true], ["tutanota.de", true],
    ["tutamail.com", true], ["keemail.me", true],
    ["mailinator.com", false], ["studio.example", false], ["seed.vactor.local", false],
    ["gmail.com.evil.example", false], ["mail.gmail.com", false], ["fakegmail.com", false],
    ["gmail.com.", false], ["gmail.com..", false], [" gmail.com", false],
  ])("matches %s exactly (allowed: %s)", (domain, allowed) => {
    expect(isPublicProviderEmail(`voice@${domain}`)).toBe(allowed);
  });

  it.each(["gmail.com", "@gmail.com", "voice@evil.example@gmail.com"])(
    "rejects malformed address %s",
    (email) => expect(isPublicProviderEmail(email)).toBe(false),
  );
});
