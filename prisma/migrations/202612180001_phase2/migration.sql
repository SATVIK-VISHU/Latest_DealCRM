ALTER TABLE "Deal" ADD COLUMN "closedById" UUID;
ALTER TABLE "Task" ADD COLUMN "priority" VARCHAR(16) NOT NULL DEFAULT 'NORMAL';
ALTER TABLE "Task" ADD CONSTRAINT task_priority_check CHECK ("priority" IN ('LOW','NORMAL','HIGH','URGENT'));
CREATE UNIQUE INDEX "PipelineStage_organizationId_pipelineId_name_key" ON "PipelineStage"("organizationId","pipelineId","name");
CREATE TABLE "SavedDealView" (
 "id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "ownerId" UUID NOT NULL,
 "name" VARCHAR(120) NOT NULL, "shared" BOOLEAN NOT NULL DEFAULT false, "configuration" JSONB NOT NULL,
 "version" INTEGER NOT NULL DEFAULT 1, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMPTZ(3) NOT NULL,
 CONSTRAINT "SavedDealView_org_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT,
 CONSTRAINT "SavedDealView_owner_fkey" FOREIGN KEY ("organizationId","ownerId") REFERENCES "OrganizationMember"("organizationId","userId") ON DELETE RESTRICT
);
CREATE INDEX "SavedDealView_organizationId_ownerId_idx" ON "SavedDealView"("organizationId","ownerId");
CREATE TABLE "WorkspaceExchangeRate" (
 "id" UUID NOT NULL PRIMARY KEY, "organizationId" UUID NOT NULL, "baseCurrency" CHAR(3) NOT NULL,
 "quoteCurrency" CHAR(3) NOT NULL, "rate" DECIMAL(19,8) NOT NULL CHECK ("rate">0),
 "effectiveAt" TIMESTAMPTZ(3) NOT NULL, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "WorkspaceExchangeRate_org_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "WorkspaceExchangeRate_pair_key" ON "WorkspaceExchangeRate"("organizationId","baseCurrency","quoteCurrency","effectiveAt");

