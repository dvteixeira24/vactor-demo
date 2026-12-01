// Exact consumer mailbox domains. Custom, disposable, and unlisted domains are excluded.
const providers = {
  Gmail: ["gmail.com", "googlemail.com"],
  "Outlook / Hotmail": ["outlook.com", "hotmail.com", "live.com", "msn.com"],
  Yahoo: ["yahoo.com", "ymail.com", "rocketmail.com"],
  iCloud: ["icloud.com", "mac.com", "me.com"],
  AOL: ["aol.com", "aim.com"],
  Proton: ["proton.me", "protonmail.com", "protonmail.ch", "pm.me"],
  GMX: ["gmx.com", "gmx.net", "gmx.de"],
  Zoho: ["zoho.com", "zohomail.com"],
  Yandex: ["yandex.com", "yandex.ru", "ya.ru"],
  Fastmail: ["fastmail.com", "fastmail.fm", "fastmail.net"],
  Tuta: ["tuta.com", "tuta.io", "tutanota.com", "tutanota.de", "tutamail.com", "keemail.me"],
};

const domains = new Set(Object.values(providers).flat());

export const publicProviderNames = Object.keys(providers).join(", ");

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isPublicProviderEmail(email: string): boolean {
  const [local, domain, extra] = normalizeEmail(email).split("@");
  return !!local && extra === undefined && domains.has(domain);
}
