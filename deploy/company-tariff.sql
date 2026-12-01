-- Additive, repeatable update. Existing paid games derive their term from paidAt.
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS "tariffExpiresAt" TIMESTAMP(3);
