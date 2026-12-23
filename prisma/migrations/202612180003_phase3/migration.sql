ALTER TABLE "Organization" ADD COLUMN "enabledCurrencies" TEXT[] NOT NULL DEFAULT ARRAY['USD']::TEXT[];
UPDATE "Organization" o SET "enabledCurrencies" = ARRAY(SELECT DISTINCT c FROM unnest(ARRAY[o."reportingCurrency"::text,o."defaultDealCurrency"::text] || ARRAY(SELECT d.currency::text FROM "Deal" d WHERE d."organizationId"=o.id)) c);
ALTER TABLE "CompanyEnrichmentJob" ADD COLUMN "generation" INTEGER NOT NULL DEFAULT 1, ADD COLUMN "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, ADD COLUMN "leaseUntil" TIMESTAMPTZ(3), ADD COLUMN "leaseToken" UUID;
ALTER TABLE "WorkflowRule" ADD COLUMN "createdById" UUID, ADD COLUMN "activatedById" UUID;
ALTER TABLE "OutboxEvent" ADD COLUMN "dedupeKey" TEXT;
CREATE UNIQUE INDEX "OutboxEvent_organizationId_dedupeKey_key" ON "OutboxEvent"("organizationId","dedupeKey");
CREATE INDEX "CompanyEnrichmentJob_status_availableAt_idx" ON "CompanyEnrichmentJob"("status","availableAt");


ALTER TABLE "Deal" ADD COLUMN "healthComputedAt" TIMESTAMPTZ(3);


ALTER TABLE "WorkspaceExchangeRate" ADD COLUMN provider TEXT NOT NULL DEFAULT 'MANUAL';

CREATE TABLE "FxRefreshRun" ("id" UUID NOT NULL, provider TEXT NOT NULL, status TEXT NOT NULL, detail TEXT, "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "completedAt" TIMESTAMPTZ(3), CONSTRAINT "FxRefreshRun_pkey" PRIMARY KEY (id));
CREATE INDEX "FxRefreshRun_provider_startedAt_idx" ON "FxRefreshRun"(provider,"startedAt");
