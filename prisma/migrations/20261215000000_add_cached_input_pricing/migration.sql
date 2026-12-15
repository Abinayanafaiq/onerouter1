BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

-- NULL mempertahankan tarif input biasa sampai tarif cache ditentukan.
ALTER TABLE "AIModel"
    ADD COLUMN "cachedInputPricePerMillion" DECIMAL(12,4);

ALTER TABLE "UsageLog"
    ADD COLUMN "cachedInputTokens" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "cachedInputCost" DECIMAL(12,6) NOT NULL DEFAULT 0;

ALTER TABLE "ApiRequestLog"
    ADD COLUMN "cachedInputTokens" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "cachedInputCost" DECIMAL(12,6) NOT NULL DEFAULT 0;

COMMIT;
