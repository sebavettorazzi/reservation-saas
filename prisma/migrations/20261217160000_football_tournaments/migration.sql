-- CreateEnum
CREATE TYPE "TournamentSport" AS ENUM ('PADEL', 'FOOTBALL');

-- CreateEnum
CREATE TYPE "TournamentEventType" AS ENUM ('GOAL', 'OWN_GOAL', 'YELLOW', 'RED');

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "halfMinutes" INTEGER NOT NULL DEFAULT 25,
ADD COLUMN     "sport" "TournamentSport" NOT NULL DEFAULT 'PADEL',
ADD COLUMN     "yellowsForSuspension" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "TournamentMatch" ADD COLUMN     "penaltiesA" INTEGER,
ADD COLUMN     "penaltiesB" INTEGER,
ADD COLUMN     "period" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "periodOver" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "TournamentTeam" ADD COLUMN     "teamName" TEXT;

-- CreateTable
CREATE TABLE "TournamentPlayer" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dni" TEXT NOT NULL,
    "number" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentPlayer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TournamentMatchEvent" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "type" "TournamentEventType" NOT NULL,
    "side" TEXT NOT NULL,
    "playerId" TEXT,
    "assistId" TEXT,
    "period" INTEGER NOT NULL,
    "second" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentMatchEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TournamentPlayer_teamId_idx" ON "TournamentPlayer"("teamId");

-- CreateIndex
CREATE INDEX "TournamentMatchEvent_matchId_createdAt_idx" ON "TournamentMatchEvent"("matchId", "createdAt");

-- AddForeignKey
ALTER TABLE "TournamentPlayer" ADD CONSTRAINT "TournamentPlayer_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "TournamentTeam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMatchEvent" ADD CONSTRAINT "TournamentMatchEvent_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "TournamentMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMatchEvent" ADD CONSTRAINT "TournamentMatchEvent_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "TournamentPlayer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentMatchEvent" ADD CONSTRAINT "TournamentMatchEvent_assistId_fkey" FOREIGN KEY ("assistId") REFERENCES "TournamentPlayer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

