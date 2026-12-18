const test=require('node:test')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const url=process.env.TEST_DATABASE_URL
test('PostgreSQL enforces tenant foreign keys and transaction rollback',{skip:!url},async()=>{
 const name=new URL(url).pathname
 if(!/test/i.test(name)||process.env.ALLOW_TEST_DATABASE!=='yes')throw Error('Use a disposable database with test in its name and ALLOW_TEST_DATABASE=yes')
 const {PrismaClient}=require('@prisma/client')
 const db=new PrismaClient({datasources:{db:{url}}})
 const marker=randomUUID()
 try{
  await assert.rejects(db.$transaction(async tx=>{
   const a=await tx.organization.create({data:{name:'Test A',slug:'test-'+marker+'-a'}})
   const b=await tx.organization.create({data:{name:'Test B',slug:'test-'+marker+'-b'}})
   const u=await tx.user.create({data:{name:'Test user',email:marker+'@example.test'}})
   await tx.organizationMember.create({data:{organizationId:b.id,userId:u.id,role:'VIEWER'}})
   const team=await tx.team.create({data:{organizationId:a.id,name:'Team A'}})
   await tx.teamMember.create({data:{organizationId:b.id,teamId:team.id,userId:u.id}})
  }), e=>e.code==='P2003')
  assert.equal(await db.organization.count({where:{slug:{startsWith:'test-'+marker}}}),0)
 }finally{await db.$disconnect()}
})
