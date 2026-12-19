-- Pago por jugador en pádel. Las parejas ya marcadas como pagas quedan con los dos pagos.
ALTER TABLE "TournamentTeam" ADD COLUMN "player1Paid" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TournamentTeam" ADD COLUMN "player2Paid" BOOLEAN NOT NULL DEFAULT false;
UPDATE "TournamentTeam" SET "player1Paid" = true, "player2Paid" = true WHERE "paid" = true;
