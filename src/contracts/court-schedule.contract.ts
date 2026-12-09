import { z } from "zod";

export const UpdateCourtSchedulesSchema = z.object({
  schedules: z.array(
    z.object({
      staffId: z.string().uuid(),
      weekday: z.number().int().min(0).max(6),
      startMinute: z.number().int().min(0).max(1439),
      endMinute: z.number().int().min(1).max(1440),
      slotInterval: z.number().int().min(15).max(120),
      isOpen: z.boolean(),
    }).refine((schedule) => !schedule.isOpen || schedule.startMinute < schedule.endMinute, {
      message: "El cierre debe ser posterior a la apertura.",
      path: ["endMinute"],
    })
  ).min(1),
});

export const UpdateAppointmentStatusSchema = z.object({
  status: z.enum(["PENDING", "CONFIRMED", "CANCELLED"]),
});

const DateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida.");

/**
 * Excepción por fecha: cierra las canchas elegidas ese día (isOpen false) o
 * reemplaza su apertura y cierre (minutos desde las 00:00, cierre hasta 1440).
 */
export const CreateScheduleExceptionSchema = z.object({
  date: DateKeySchema,
  staffIds: z.array(z.string().uuid()).min(1, "Elegí al menos una cancha."),
  isOpen: z.boolean(),
  startMinute: z.number().int().min(0).max(1439).nullable().optional(),
  endMinute: z.number().int().min(1).max(1440).nullable().optional(),
  note: z.string().trim().max(120).nullable().optional(),
}).refine(
  (exception) =>
    !exception.isOpen ||
    (exception.startMinute != null &&
      exception.endMinute != null &&
      exception.startMinute < exception.endMinute),
  { message: "El cierre debe ser posterior a la apertura.", path: ["endMinute"] }
);

export const DeleteScheduleExceptionsSchema = z.object({
  ids: z.array(z.string().uuid()).min(1),
});
