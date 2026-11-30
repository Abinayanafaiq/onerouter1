-- Tabel ringkasan harian untuk log yang sudah melewati masa simpan.
-- Hanya menambah tabel baru, tidak mengubah tabel yang ada.

CREATE TABLE IF NOT EXISTS "UsageLogArchive" (
    "day" DATE NOT NULL,
    "userId" TEXT NOT NULL DEFAULT '',
    "modelId" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "requests" BIGINT NOT NULL DEFAULT 0,
    "inputTokens" BIGINT NOT NULL DEFAULT 0,
    "outputTokens" BIGINT NOT NULL DEFAULT 0,
    "totalTokens" BIGINT NOT NULL DEFAULT 0,
    "totalCost" DECIMAL(20,6) NOT NULL DEFAULT 0,

    CONSTRAINT "UsageLogArchive_pkey" PRIMARY KEY ("day","userId","modelId","model","provider","status")
);

CREATE INDEX IF NOT EXISTS "UsageLogArchive_userId_idx" ON "UsageLogArchive"("userId");

CREATE TABLE IF NOT EXISTS "ApiRequestLogArchive" (
    "day" DATE NOT NULL,
    "apiKeyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "success" BOOLEAN NOT NULL,
    "requests" BIGINT NOT NULL DEFAULT 0,
    "inputTokens" BIGINT NOT NULL DEFAULT 0,
    "outputTokens" BIGINT NOT NULL DEFAULT 0,
    "totalTokens" BIGINT NOT NULL DEFAULT 0,
    "totalCost" DECIMAL(20,6) NOT NULL DEFAULT 0,
    "responseTimeSum" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "ApiRequestLogArchive_pkey" PRIMARY KEY ("day","apiKeyId","userId","model","provider","success")
);

CREATE INDEX IF NOT EXISTS "ApiRequestLogArchive_userId_idx" ON "ApiRequestLogArchive"("userId");
CREATE INDEX IF NOT EXISTS "ApiRequestLogArchive_apiKeyId_idx" ON "ApiRequestLogArchive"("apiKeyId");

-- Index BRIN (ukurannya hanya beberapa KB) supaya job retensi bisa mencari
-- baris lama tanpa memindai seluruh tabel.
CREATE INDEX IF NOT EXISTS "UsageLog_createdAt_idx" ON "UsageLog" USING BRIN ("createdAt");
CREATE INDEX IF NOT EXISTS "TokenReservation_createdAt_idx" ON "TokenReservation" USING BRIN ("createdAt");
