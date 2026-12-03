-- Append-only service diagnostics. No business tables or existing records are changed.
CREATE TABLE IF NOT EXISTS "TechnicalError" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "source" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "method" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "providerCode" TEXT,
  "status" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "TechnicalError_createdAt_idx" ON "TechnicalError"("createdAt");
CREATE INDEX IF NOT EXISTS "TechnicalError_operation_createdAt_idx" ON "TechnicalError"("operation", "createdAt");
