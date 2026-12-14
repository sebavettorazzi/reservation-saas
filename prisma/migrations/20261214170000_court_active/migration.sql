-- Canchas activas o desactivadas desde el panel. Las existentes quedan activas.
ALTER TABLE "Staff" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
