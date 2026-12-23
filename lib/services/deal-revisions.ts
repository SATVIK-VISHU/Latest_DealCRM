import { Prisma } from '@prisma/client'
type Tx=Prisma.TransactionClient
// Revisions are append-only. Financial decimals serialize to strings through Prisma.
export async function recordRevision(tx:Tx,organizationId:string,dealId:string,actorId:string|null,reason:string,baseline=false) {
 const deal=await tx.deal.findFirstOrThrow({where:{id:dealId,organizationId}})
 if(baseline && await tx.dealRevision.findUnique({where:{organizationId_dealId_version:{organizationId,dealId,version:deal.version}},select:{id:true}}))return
 const [customFields,contacts]=await Promise.all([
  tx.customFieldValue.findMany({where:{organizationId,dealId},orderBy:{fieldId:'asc'}}),
  tx.dealContact.findMany({where:{organizationId,dealId},select:{contactId:true,buyerRole:true,isPrimary:true},orderBy:{contactId:'asc'}})
 ])
 const snapshot=JSON.parse(JSON.stringify({deal,customFields,contacts})) as Prisma.InputJsonValue
 await tx.dealRevision.createMany({data:[{organizationId,dealId,version:deal.version,actorId,reason,snapshot}],skipDuplicates:baseline})
}
