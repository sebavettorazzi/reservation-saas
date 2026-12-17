-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "askAvailability" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "matchMinutes" INTEGER NOT NULL DEFAULT 90;

-- AlterTable
ALTER TABLE "TournamentTeam" ADD COLUMN     "availability" JSONB;
