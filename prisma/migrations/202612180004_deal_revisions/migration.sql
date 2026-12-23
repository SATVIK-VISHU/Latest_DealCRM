CREATE TABLE "DealRevision" (
 "id" UUID NOT NULL,
 "organizationId" UUID NOT NULL,
 "dealId" UUID NOT NULL,
 "version" INTEGER NOT NULL,
 "actorId" UUID,
 "reason" TEXT NOT NULL,
 "snapshot" JSONB NOT NULL,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "DealRevision_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "DealRevision_org_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT,
 CONSTRAINT "DealRevision_deal_fkey" FOREIGN KEY ("organizationId","dealId") REFERENCES "Deal"("organizationId","id") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "DealRevision_organizationId_dealId_version_key" ON "DealRevision"("organizationId","dealId","version");
CREATE INDEX "DealRevision_organizationId_dealId_createdAt_idx" ON "DealRevision"("organizationId","dealId","createdAt");
-- Existing deals start with their current state. Earlier full snapshots cannot be reconstructed.
INSERT INTO "DealRevision" ("id","organizationId","dealId","version","reason","snapshot")
SELECT gen_random_uuid(),d."organizationId",d.id,d.version,'BASELINE',
 jsonb_build_object(
  'deal',to_jsonb(d) || jsonb_build_object(
   'amount',d.amount::text,'weightedAmount',d."weightedAmount"::text,
   'convertedAmount',d."convertedAmount"::text,'weightedConvertedAmount',d."weightedConvertedAmount"::text,
   'exchangeRateUsed',d."exchangeRateUsed"::text),
  'customFields',COALESCE((SELECT jsonb_agg(to_jsonb(v) || jsonb_build_object('valueNumber',v."valueNumber"::text)) FROM "CustomFieldValue" v WHERE v."organizationId"=d."organizationId" AND v."dealId"=d.id),'[]'::jsonb),
  'contacts',COALESCE((SELECT jsonb_agg(jsonb_build_object('contactId',c."contactId",'buyerRole',c."buyerRole",'isPrimary',c."isPrimary")) FROM "DealContact" c WHERE c."organizationId"=d."organizationId" AND c."dealId"=d.id),'[]'::jsonb)
 ) FROM "Deal" d;
