import { z } from "zod";

/**
 * Imagen de un negocio: una ruta de un archivo del repo (`/brand/...`) o una
 * URL https. Se usa dentro de `url("...")` en CSS, así que no se aceptan
 * comillas, paréntesis, barras invertidas ni espacios.
 */
export const BRAND_IMAGE_PATTERN = /^(\/brand\/(?!.*\.\.)[A-Za-z0-9._\/-]+|https:\/\/[^\s"'()\\<>]+)$/;

const BrandImageSchema = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === "" || BRAND_IMAGE_PATTERN.test(value), {
    message: "La imagen tiene que ser una ruta /brand/... o una URL que empiece con https://.",
  })
  .transform((value) => (value === "" ? null : value));

/** Logo y portada del negocio. Vacío = sin imagen. */
export const BrandingSchema = z.object({
  logoUrl: BrandImageSchema,
  coverImageUrl: BrandImageSchema,
});

export type BrandingInput = z.infer<typeof BrandingSchema>;
