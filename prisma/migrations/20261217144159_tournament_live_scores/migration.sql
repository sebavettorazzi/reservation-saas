-- CreateEnum
CREATE TYPE "TournamentMatchStatus" AS ENUM ('PENDING', 'LIVE', 'FINISHED');

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "goldenPoint" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "superTiebreak" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "TournamentMatch" ADD COLUMN     "manualSets" JSONB,
ADD COLUMN     "pointLog" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "scoreUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "status" "TournamentMatchStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "winner" TEXT;
