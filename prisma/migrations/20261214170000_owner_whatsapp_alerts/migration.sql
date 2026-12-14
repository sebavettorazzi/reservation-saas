-- Avisos por WhatsApp al dueño del negocio (Premium).
CREATE TYPE "NotificationKind" AS ENUM ('CUSTOMER_CONFIRMATION', 'OWNER_NEW_BOOKING', 'OWNER_CONFIRMED', 'OWNER_CANCELLED');

ALTER TABLE "Notification" ADD COLUMN "kind" "NotificationKind" NOT NULL DEFAULT 'CUSTOMER_CONFIRMATION';

ALTER TABLE "Business" ADD COLUMN "ownerAlertPhone" TEXT;
