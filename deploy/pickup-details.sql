-- QR and pickup code may be saved before arrival, while the storage deadline is unknown.
-- Existing encrypted pickup data and deadlines remain unchanged; safe to rerun.
ALTER TABLE "PickupSecret" ALTER COLUMN "storageUntil" DROP NOT NULL;
