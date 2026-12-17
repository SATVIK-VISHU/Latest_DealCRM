import domain from '../../../domain.cjs'
export const runtime='nodejs'
export async function POST(request:Request){
 try {
  const body=await request.text()
  if(body.length>100000)return Response.json({error:'Too large'},{status:413})
  const result=domain.execute(JSON.parse(body))
  return Response.json(result.data,{status:result.status})
 }catch{return Response.json({error:'Invalid request'},{status:400})}
}
