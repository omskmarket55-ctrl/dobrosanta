-- Safe to repeat. Legacy encrypted pickup details are summarized on the first authorized read.
ALTER TABLE "PickupSecret" ADD COLUMN IF NOT EXISTS "detailsMetadata" JSONB;
