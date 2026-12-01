import { z } from "zod";

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""));

// z.url() alone accepts javascript: and data: — this link is rendered as an href.
const webUrl = z.url({ protocol: /^https?$/ });

export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters")
    .max(60),
  tagline: optionalText(120),
  bio: optionalText(2000),
  location: optionalText(80),
  accent: optionalText(60),
  websiteUrl: z.union([z.literal(""), webUrl]).optional(),
  yearsExperience: z.coerce.number().int().min(0).max(80).optional(),
  languages: z.array(z.string().max(40)).max(10).default([]),
  voiceTags: z.array(z.string().max(40)).max(10).default([]),
  isPublished: z.coerce.boolean().default(false),
});
