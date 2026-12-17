-- Run after Prisma-generated tables; review on disposable DB.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE UNIQUE INDEX company_active_domain_uniq
 ON "Company" ("organizationId","normalizedDomain")
 WHERE "deletedAt" IS NULL AND "normalizedDomain" IS NOT NULL;
CREATE INDEX company_name_trgm ON "Company"
 USING gin (name gin_trgm_ops);
CREATE INDEX deal_name_trgm ON "Deal" USING gin (name gin_trgm_ops);
CREATE INDEX company_metadata_gin ON "Company"
 USING gin ("scrapedMetadata" jsonb_path_ops);
CREATE INDEX custom_value_gin ON "CustomFieldValue"
 USING gin ("valueJson" jsonb_path_ops);
-- In larger deployments create indexes concurrently OUTSIDE a tx.
CREATE UNIQUE INDEX pipeline_active_default_uniq
 ON "Pipeline" ("organizationId") WHERE "isDefault" AND NOT "isArchived";
CREATE UNIQUE INDEX stage_terminal_uniq
 ON "PipelineStage" ("organizationId","pipelineId","stageType")
 WHERE "isActive" AND "stageType" IN ('WON','LOST');
CREATE UNIQUE INDEX contact_primary_uniq
 ON "DealContact" ("organizationId","dealId") WHERE "isPrimary";
CREATE UNIQUE INDEX stage_current_interval_uniq
 ON "DealStageHistory" ("organizationId","dealId") WHERE "exitedAt" IS NULL;
CREATE UNIQUE INDEX enrichment_active_job_uniq
 ON "CompanyEnrichmentJob" ("organizationId","companyId")
 WHERE status IN ('PENDING','RUNNING','RETRYING');
CREATE UNIQUE INDEX alert_open_uniq
 ON "DealAlert" ("organizationId","dealId",type) WHERE status='OPEN';
-- Same tenant and parent pipeline for current stage.
ALTER TABLE "Deal" ADD CONSTRAINT deal_stage_pipeline_fk
 FOREIGN KEY ("organizationId","pipelineId","stageId")
 REFERENCES "PipelineStage" ("organizationId","pipelineId",id)
 ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "PipelineStage" ADD CONSTRAINT stage_probability_check
 CHECK ("defaultProbability" BETWEEN 0 AND 100
  AND ("rottingThresholdDays" IS NULL OR "rottingThresholdDays">0)
  AND (("stageType"='WON' AND "defaultProbability"=100
        AND "forecastCategory"='CLOSED')
    OR ("stageType"='LOST' AND "defaultProbability"=0
        AND "forecastCategory"='OMITTED')
    OR ("stageType"='OPEN' AND "forecastCategory" IN
        ('PIPELINE','BEST_CASE','COMMIT','OMITTED'))));
ALTER TABLE "Deal" ADD CONSTRAINT deal_financial_check
 CHECK (amount>=0 AND "convertedAmount">=0 AND "exchangeRateUsed">0
 AND probability BETWEEN 0 AND 100
 AND ("probabilityOverride" IS NULL OR "probabilityOverride" BETWEEN 0 AND 100)
 AND "healthScore" BETWEEN 0 AND 100
 AND "weightedAmount"=round(amount*probability/100,4)
 AND "convertedAmount"=round(amount*"exchangeRateUsed",4)
 AND "weightedConvertedAmount"=round("convertedAmount"*probability/100,4)
 AND ((status='OPEN' AND "actualCloseAt" IS NULL
    AND "forecastCategory" <> 'CLOSED')
 OR (status='WON' AND "actualCloseAt" IS NOT NULL AND probability=100
    AND "forecastCategory"='CLOSED')
 OR (status='LOST' AND "actualCloseAt" IS NOT NULL AND probability=0
    AND "forecastCategory"='OMITTED'
    AND length(btrim(coalesce("lostReason",'')))>0)));
ALTER TABLE "Company" ADD CONSTRAINT company_confidence_check
 CHECK ("confidenceScore" IS NULL OR "confidenceScore" BETWEEN 0 AND 1);
ALTER TABLE "Company" ADD CONSTRAINT company_employee_check
 CHECK ("employeeCount" IS NULL OR "employeeCount">=0);
ALTER TABLE "ExchangeRate" ADD CONSTRAINT fx_positive CHECK (rate>0);
ALTER TABLE "DealStageHistory" ADD CONSTRAINT stage_duration_check
 CHECK (("exitedAt" IS NULL AND "durationSeconds" IS NULL)
 OR ("exitedAt">="enteredAt" AND "durationSeconds">=0
     AND "durationSeconds" IS NOT NULL AND "exitedAt" IS NOT NULL));
ALTER TABLE "SalesQuota" ADD CONSTRAINT quota_valid
 CHECK ("periodEnd">"periodStart" AND "targetAmount">=0);
ALTER TABLE "CustomFieldValue" ADD CONSTRAINT custom_single_value
 CHECK (num_nonnulls("valueText","valueNumber","valueDate",
                       "valueBoolean","valueJson")=1);
-- Optional RLS deployment example ONLY; do not apply independently
-- of all tenant tables, role separation and bootstrap policy.
-- ALTER TABLE "Deal" ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE "Deal" FORCE ROW LEVEL SECURITY;
-- CREATE POLICY deal_tenant ON "Deal" USING
-- ("organizationId"=nullif(current_setting('app.current_org_id',true),'')::uuid)
-- WITH CHECK ("organizationId"=
-- nullif(current_setting('app.current_org_id',true),'')::uuid);
-- In each transaction, parameterized:
-- SELECT set_config('app.current_org_id', $1, true);
