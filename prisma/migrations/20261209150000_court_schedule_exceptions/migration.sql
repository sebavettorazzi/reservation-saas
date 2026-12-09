-- CreateTable
CREATE TABLE "CourtScheduleException" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "isOpen" BOOLEAN NOT NULL DEFAULT false,
    "startMinute" INTEGER,
    "endMinute" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourtScheduleException_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CourtScheduleException_date_idx" ON "CourtScheduleException"("date");

-- CreateIndex
CREATE UNIQUE INDEX "CourtScheduleException_staffId_date_key" ON "CourtScheduleException"("staffId", "date");

-- AddForeignKey
ALTER TABLE "CourtScheduleException" ADD CONSTRAINT "CourtScheduleException_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "Staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Horario base real del complejo 2 de Abril (horario argentino).
-- Lunes a viernes: primer turno 18:00, último turno 23:00 (cierra 24:00).
-- Sábado: primer turno 15:00, último turno 23:00. Domingo: cerrado.
-- Turnos de una hora. Si el negocio no existe, no cambia nada.
INSERT INTO "CourtSchedule" ("id", "staffId", "weekday", "startMinute", "endMinute", "slotInterval", "isOpen")
SELECT
  md5(staff."id" || '-' || weekday::text || '-2-de-abril'),
  staff."id",
  weekday,
  CASE WHEN weekday = 6 THEN 900 ELSE 1080 END,
  1440,
  60,
  weekday <> 0
FROM "Staff" AS staff
JOIN "Business" AS business ON business."id" = staff."businessId"
CROSS JOIN generate_series(0, 6) AS weekday
WHERE business."slug" = '2-de-abril'
ON CONFLICT ("staffId", "weekday") DO UPDATE SET
  "startMinute" = EXCLUDED."startMinute",
  "endMinute" = EXCLUDED."endMinute",
  "slotInterval" = EXCLUDED."slotInterval",
  "isOpen" = EXCLUDED."isOpen";
