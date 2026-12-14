import { z } from "zod";

const CourtNameSchema = z.string().trim().min(2, "Poné un nombre de al menos 2 letras.").max(60);

/**
 * Tarifa de una cancha nueva: una que ya existe (la comparte con otras canchas,
 * como "Cancha césped natural - 60 min") o una nueva con su tipo, duración y precio
 * (por ejemplo "Pádel - 90 min").
 */
export const CourtTariffSchema = z.union([
  z.object({ serviceId: z.string().uuid() }),
  z.object({
    name: z.string().trim().min(2, "Poné el tipo de cancha.").max(60),
    duration: z.coerce.number().int().min(15).max(480),
    price: z.coerce.number().positive().max(1_000_000),
  }),
]);

export const CreateCourtSchema = z.object({
  name: CourtNameSchema,
  tariff: CourtTariffSchema,
});

export const UpdateCourtSchema = z
  .object({
    name: CourtNameSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((input) => input.name !== undefined || input.active !== undefined, {
    message: "Nada para actualizar.",
  });

export type CreateCourtInput = z.infer<typeof CreateCourtSchema>;
export type UpdateCourtInput = z.infer<typeof UpdateCourtSchema>;
