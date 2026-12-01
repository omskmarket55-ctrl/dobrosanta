-- Repeatable, non-destructive schema update for private corporate accounts and game settings.
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;
ALTER TABLE "User" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "login" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "corporateOnly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "corporateOrganizationId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_login_key" ON "User"("login");
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS "allowedProviders" "MarketplaceProvider"[] NOT NULL DEFAULT ARRAY[]::"MarketplaceProvider"[];
ALTER TABLE "Game" ADD COLUMN IF NOT EXISTS "officeAddress" TEXT;
