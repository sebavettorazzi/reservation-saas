import { z } from "zod";

export const BUSINESS_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const BusinessSignupSchema = z.object({
  owner: z.object({
    name: z.string().trim().min(2).max(80),
    email: z.email().trim().toLowerCase().max(120),
    password: z.string().min(8).max(128),
  }),
  business: z.object({
    name: z.string().trim().min(2).max(80),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(3)
      .max(60)
      .regex(BUSINESS_SLUG_PATTERN, "Usá solo letras, números y guiones.")
      .optional(),
    category: z.enum(["GENERAL", "SALON", "SPORTS", "DENTAL", "BEAUTY"]).default("GENERAL"),
    tagline: z.string().trim().max(120).optional(),
  }),
});

export type BusinessSignupInput = z.infer<typeof BusinessSignupSchema>;
