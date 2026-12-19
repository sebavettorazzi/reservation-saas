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
    sport: z.enum(["PADEL", "FOOTBALL"]).default("PADEL"),
    /** Fútbol: minutos de cada tiempo. */
    halfMinutes: z.coerce.number().int().min(5, "Cada tiempo tiene que durar al menos 5 minutos.").max(60).default(25),
    /** Fútbol: amarillas acumuladas que suspenden una fecha (0 = no se acumulan). */
    yellowsForSuspension: z.coerce.number().int().min(0).max(10).default(0),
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

/** Lo mismo, cargado por el organizador logueado: el teléfono puede quedar vacío. */
const OptionalPhoneSchema = z.union([z.string().trim().length(0), PhoneSchema]).default("");
export const OrganizerRegisterTeamSchema = RegisterTeamSchema.extend({
  player1Phone: OptionalPhoneSchema,
  player2Phone: OptionalPhoneSchema,
});

const DniSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[.\s-]/g, ""))
  .pipe(z.string().regex(/^\d{6,9}$/, "Poné un DNI válido (solo números)."));

export const FootballPlayerSchema = z.object({
  name: PlayerNameSchema,
  dni: DniSchema,
  number: z
    .union([z.literal("").transform(() => null), z.null(), z.coerce.number().int().min(0).max(99)])
    .optional()
    .transform((value) => value ?? null),
});

/** Inscripción de un equipo de fútbol: delegado y lista de buena fe (7 a 14 jugadores). */
export const RegisterFootballTeamSchema = z
  .object({
    categoryId: z.string().uuid("Elegí una categoría."),
    availability: AvailabilitySchema.optional(),
    teamName: z.string().trim().min(2, "Poné el nombre del equipo.").max(40),
    captainName: PlayerNameSchema,
    captainPhone: PhoneSchema,
    players: z
      .array(FootballPlayerSchema)
      .min(7, "La lista de buena fe tiene que tener al menos 7 jugadores.")
      .max(14, "La lista de buena fe puede tener hasta 14 jugadores."),
  })
  .refine((input) => new Set(input.players.map((player) => player.dni)).size === input.players.length, {
    message: "Hay dos jugadores con el mismo DNI.",
    path: ["players"],
  });

export const UpdateTeamSchema = z.union([
  /** Pádel: pago de un jugador (va antes que { paid } para no perder playerPaid). */
  z.object({ playerPaid: z.union([z.literal(1), z.literal(2)]), paid: z.boolean() }),
  z.object({ paid: z.boolean() }),
  /** Cambiar jugadores o teléfonos (se da de baja uno y entra otro). */
  z.object({
    player1Name: PlayerNameSchema,
    player1Phone: z.union([z.string().trim().length(0), PhoneSchema]).default(""),
    player2Name: PlayerNameSchema,
    player2Phone: z.union([z.string().trim().length(0), PhoneSchema]).default(""),
  }),
  /** Intercambiar de zona con otra pareja de la misma categoría. */
  z.object({ swapWithTeamId: z.string().uuid() }),
  /** Elegir la zona de la pareja con el fixture armado: letra, "new" (zona nueva) o null (sin zona). */
  z.object({ setGroup: z.union([z.literal("new"), z.string().regex(/^[A-Z]$/), z.null()]) }),
]);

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
  /** Zonas nuevas con las parejas sin zona, sin tocar las que ya existen. */
  z.object({
    action: z.literal("draw_unzoned"),
    categoryId: z.string().uuid(),
    groupSize: z.union([z.literal(3), z.literal(4)]),
  }),
  z.object({
    action: z.literal("update_settings"),
    askAvailability: z.boolean().optional(),
    /** Pádel: se pueden cambiar con el torneo en juego; los marcadores se recalculan con la regla nueva. */
    goldenPoint: z.boolean().optional(),
    superTiebreak: z.boolean().optional(),
  }),
  z.object({ action: z.literal("schedule_matches") }),
  z.object({ action: z.literal("clear_schedule") }),
  z.object({ action: z.literal("simulate_results") }),
  z.object({ action: z.literal("fill_example") }),
]);

export type RegisterFootballTeamInput = z.infer<typeof RegisterFootballTeamSchema>;
export type FootballPlayerInput = z.infer<typeof FootballPlayerSchema>;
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
  z.object({ action: z.literal("period_start") }),
  z.object({ action: z.literal("period_end") }),
  z.object({
    action: z.literal("goal"),
    side: z.enum(["A", "B"]),
    playerId: z.string().uuid().nullable().optional(),
    assistId: z.string().uuid().nullable().optional(),
    ownGoal: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("card"),
    side: z.enum(["A", "B"]),
    playerId: z.string().uuid("Elegí el jugador."),
    color: z.enum(["YELLOW", "RED"]),
  }),
  z.object({ action: z.literal("delete_event"), eventId: z.string().uuid() }),
  z.object({
    action: z.literal("penalties"),
    a: z.coerce.number().int().min(0).max(99),
    b: z.coerce.number().int().min(0).max(99),
  }),
  z.object({
    action: z.literal("manual_goals"),
    a: z.coerce.number().int().min(0).max(99),
    b: z.coerce.number().int().min(0).max(99),
    penaltiesA: z.coerce.number().int().min(0).max(99).nullable().optional(),
    penaltiesB: z.coerce.number().int().min(0).max(99).nullable().optional(),
  }),
  z.object({ action: z.literal("reopen") }),
  z.object({
    action: z.literal("schedule"),
    date: DateSchema,
    time: z.string().regex(/^\d{2}:\d{2}$/, "Hora inválida."),
    courtId: z.string().uuid("Elegí una cancha."),
  }),
  z.object({ action: z.literal("unschedule") }),
  /** Cambiar a mano quién juega: null = automático (cuadro), sin el campo = no se toca. */
  z.object({
    action: z.literal("set_teams"),
    teamAId: z.string().uuid().nullable().optional(),
    teamBId: z.string().uuid().nullable().optional(),
  }),
  z.object({ action: z.literal("create_link") }),
  z.object({ action: z.literal("revoke_link") }),
]);

/** Lo que se puede hacer desde el link del partido: el marcador en vivo. */
export const ScorerActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("period_start") }),
  z.object({ action: z.literal("period_end") }),
  z.object({
    action: z.literal("goal"),
    side: z.enum(["A", "B"]),
    playerId: z.string().uuid().nullable().optional(),
    assistId: z.string().uuid().nullable().optional(),
    ownGoal: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("card"),
    side: z.enum(["A", "B"]),
    playerId: z.string().uuid("Elegí el jugador."),
    color: z.enum(["YELLOW", "RED"]),
  }),
  z.object({ action: z.literal("delete_event"), eventId: z.string().uuid() }),
  z.object({
    action: z.literal("penalties"),
    a: z.coerce.number().int().min(0).max(99),
    b: z.coerce.number().int().min(0).max(99),
  }),

  z.object({ action: z.literal("point"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("game"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("serve"), side: z.enum(["A", "B"]) }),
  z.object({ action: z.literal("clock_start") }),
  z.object({ action: z.literal("clock_pause") }),
  z.object({ action: z.literal("undo") }),
]);

/** Jugador agregado a la lista de buena fe desde el panel. */
export const AddPlayerSchema = FootballPlayerSchema;
