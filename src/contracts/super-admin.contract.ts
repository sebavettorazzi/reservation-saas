import { z } from "zod";
import { CATEGORY_VALUES } from "@/lib/business-categories";
import { PLANS } from "@/lib/plans";
import { BUSINESS_SLUG_PATTERN } from "./signup.contract";

const PlanSchema = z.enum(PLANS as unknown as ["BASE", "PREMIUM"]);
const PasswordSchema = z.string().min(8, "La contraseña debe tener al menos 8 caracteres.").max(128);

/**
 * Admin de un negocio. Si el email ya tiene cuenta, se usa esa cuenta y la
 * contraseña se ignora; si no, la contraseña es obligatoria.
 */
export const AdminAccountSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().trim().toLowerCase().max(120),
  password: z.union([PasswordSchema, z.literal("")]).optional(),
});

export const CreateBusinessSchema = z.object({
  business: z.object({
    name: z.string().trim().min(2).max(80),
    slug: z
      .union([
        z
          .string()
          .trim()
          .toLowerCase()
          .min(3)
          .max(60)
          .regex(BUSINESS_SLUG_PATTERN, "Usá solo letras, números y guiones."),
        z.literal(""),
      ])
      .optional(),
    category: z.enum(CATEGORY_VALUES).default("GENERAL"),
    plan: PlanSchema.default("BASE"),
  }),
  admin: AdminAccountSchema,
});

export const ChangePlanSchema = z.object({ plan: PlanSchema });

export const SetSuspendedSchema = z.object({ suspended: z.boolean() });

export const SetPasswordSchema = z.object({ password: PasswordSchema });

export type AdminAccountInput = z.infer<typeof AdminAccountSchema>;
export type CreateBusinessInput = z.infer<typeof CreateBusinessSchema>;
