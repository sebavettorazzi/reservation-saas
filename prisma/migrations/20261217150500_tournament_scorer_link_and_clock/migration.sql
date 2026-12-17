-- AlterTable
ALTER TABLE "TournamentMatch" ADD COLUMN     "firstServer" TEXT,
ADD COLUMN     "scorerToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "TournamentMatch_scorerToken_key" ON "TournamentMatch"("scorerToken");

-- AlterTable
ALTER TABLE "TournamentMatch" ADD COLUMN     "clockSeconds" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "clockStartedAt" TIMESTAMP(3);

-- La duración por partido ya no se pide: los horarios los elige el
-- organizador, con al menos 60 minutos entre partidos de la misma cancha.
ALTER TABLE "Tournament" DROP COLUMN "matchMinutes";
