import { z } from "zod";
import { CATEGORIES } from "@/lib/taxonomy";

/** Upload metadata only; the server measures duration and peaks itself. */
export const clipSchema = z.object({
  title: z.string().trim().min(1, "Give your clip a title").max(100),
  description: z.string().trim().max(1000).optional().or(z.literal("")),
  category: z.enum(CATEGORIES),
  tags: z.array(z.string().max(40)).max(10).default([]),
});
