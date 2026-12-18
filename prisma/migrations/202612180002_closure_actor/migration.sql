ALTER TABLE "Deal" ADD CONSTRAINT "Deal_closedBy_membership_fkey"
 FOREIGN KEY ("organizationId","closedById") REFERENCES "OrganizationMember"("organizationId","userId")
 ON DELETE RESTRICT ON UPDATE CASCADE;
