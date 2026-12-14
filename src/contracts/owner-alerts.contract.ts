import { z } from "zod";

/** WhatsApp del dueño para los avisos de reservas. Vacío = sin avisos. */
export const OwnerAlertPhoneSchema = z.object({
  phone: z.string().trim().max(40),
});
