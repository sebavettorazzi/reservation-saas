import { z } from "zod";

const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.");
const TimeSchema = z
  .string()
  .regex(/^\d{2}:\d{2}$/, "Hora inválida.")
  .transform((value) => {
    const [hours, minutes] = value.split(":").map(Number);
    // "00:00" como cierre es medianoche.
    return hours * 60 + minutes;
  });

export const TournamentCategorySchema = z.object({
  name: z.string().trim().min(1, "Poné el nombre de la categoría.").max(40),
  maxTeams: z.coerce.number().int().min(3, "El cupo mínimo es de 3 parejas.").max(64),
  price: z.coerce.number().min(0).max(10_000_000),
});

export const CreateTournamentSchema = z
  .object({
    name: z.string().trim().min(3, "Poné un nombre de al menos 3 letras.").max(80),
    description: z.string().trim().max(500).optional().default(""),
    startDate: DateSchema,
    endDate: DateSchema,
    dayStart: TimeSchema,
    dayEnd: TimeSchema,
    courtIds: z.array(z.string().uuid()).min(1, "Elegí al menos una cancha."),
    goldenPoint: z.boolean().default(true),
    superTiebreak: z.boolean().default(true),
    askAvailability: z.boolean().default(false),
    categories: z.array(TournamentCategorySchema).min(1, "Agregá al menos una categoría."),
  })
  .transform((input) => ({ ...input, dayEnd: input.dayEnd === 0 ? 1440 : input.dayEnd }))
  .refine((input) => input.endDate >= input.startDate, {
    message: "La fecha de fin tiene que ser igual o posterior a la de inicio.",
    path: ["endDate"],
  })
  .refine((input) => input.dayEnd - input.dayStart >= 60, {
    message: "La franja horaria tiene que ser de al menos una hora.",
    path: ["dayEnd"],
  })
  .refine(
    (input) => new Set(input.categories.map((category) => category.name.toLowerCase())).size === input.categories.length,
    { message: "Hay dos categorías con el mismo nombre.", path: ["categories"] }
  );

const PhoneSchema = z
  .string()
  .trim()
  .min(6, "Poné un teléfono válido.")
  .max(30)
  .regex(/^[+\d\s()-]+$/, "Poné un teléfono válido.");
const PlayerNameSchema = z.string().trim().min(2, "Poné nombre y apellido.").max(60);

/** Días que puede jugar la pareja y desde qué hora (minutos desde las 00:00). */
export const AvailabilitySchema = z.object({
  days: z
    .array(z.object({ date: DateSchema, fromMinute: z.coerce.number().int().min(0).max(1440) }))
    .max(31),
});

export const RegisterTeamSchema = z.object({
  categoryId: z.string().uuid("Elegí una categoría."),
  availability: AvailabilitySchema.optional(),
  player1Name: PlayerNameSchema,
  player1Phone: PhoneSchema,
  player2Name: PlayerNameSchema,
  player2Phone: PhoneSchema,
});

export const UpdateTeamSchema = z.object({ paid: z.boolean() });

export const TournamentActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("close_registration") }),
  z.object({ action: z.literal("open_registration") }),
  z.object({
    action: z.literal("generate_fixture"),
    categoryId: z.string().uuid(),
    groupSize: z.union([z.literal(3), z.literal(4)]),
    qualifiersPerGroup: z.union([z.literal(2), z.literal(3)]),
  }),
  z.object({ action: z.literal("clear_fixture"), categoryId: z.string().uuid() }),
  z.object({
    action: z.literal("update_settings"),
    askAvailability: z.boolean().optional(),
  }),
  z.object({ action: z.literal("schedule_matches") }),
  z.object({ action: z.literal("clear_schedule") }),
  z.object({ action: z.literal("simulate_results") }),
]);

export type CreateTournamentInput = z.infer<typeof CreateTournamentSchema>;
export type RegisterTeamInput = z.infer<typeof RegisterTeamSchema>;
export type TournamentAction = z.infer<typeof TournamentActionSchema>;

const SetSchema = z.object({
  a: z.coerce.number().int().min(0).max(99),
  b: z.coerce.number().int().min(0).max(99),
});

export const ScoreMatchSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("point"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("game"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("serve"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("clock_start") }),
  z.object({ action: z.literal("clock_pause") }),
  z.object({ action: z.literal("undo") }),
  z.object({ action: z.literal("manual"), sets: z.array(SetSchema).min(1).max(5) }),
  z.object({ action: z.literal("reset") }),
  z.object({
    action: z.literal("schedule"),
    date: DateSchema,
    time: z.string().regex(/^\d{2}:\d{2}$/, "Hora inválida."),
    courtId: z.string().uuid("Elegí una cancha."),
  }),
  z.object({ action: z.literal("unschedule") }),
  z.object({ action: z.literal("create_link") }),
  z.object({ action: z.literal("revoke_link") }),
]);

/** Lo que se puede hacer desde el link del partido: solo el punto a punto. */
export const ScorerActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("point"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("game"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("serve"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("clock_start") }),
  z.object({ action: z.literal("clock_pause") }),
  z.object({ action: z.literal("undo") }),
]);
