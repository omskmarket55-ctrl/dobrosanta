CREATE TABLE IF NOT EXISTS "AcquiringSettings" (
  "id" TEXT PRIMARY KEY DEFAULT 'tbank',
  "mode" TEXT NOT NULL DEFAULT 'sandbox',
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "corporateEnabled" BOOLEAN NOT NULL DEFAULT true,
  "charityEnabled" BOOLEAN NOT NULL DEFAULT false,
  "credentialId" TEXT,
  "receiptsEnabled" BOOLEAN NOT NULL DEFAULT false,
  "donationReceipts" BOOLEAN NOT NULL DEFAULT false,
  "taxation" TEXT NOT NULL DEFAULT '',
  "tax" TEXT NOT NULL DEFAULT 'none',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "AcquiringCredential" (
  "id" TEXT PRIMARY KEY,
  "mode" TEXT NOT NULL,
  "terminalKey" TEXT NOT NULL,
  "passwordCipher" TEXT NOT NULL,
  "passwordIv" TEXT NOT NULL,
  "passwordAuthTag" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "acquiringMode" TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "acquiringCredentialId" TEXT;
