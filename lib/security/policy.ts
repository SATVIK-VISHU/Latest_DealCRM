export const capabilities = [
 'deals.view','deals.create','deals.edit','deals.transition','deals.reopen','deals.archive',
 'deals.assign','deals.export','currency.manage','pipelines.manage','fields.manage',
 'members.manage','teams.manage','profiles.manage','analytics.view','workflows.view',
 'workflows.draft','workflows.activate','workflows.replay'
] as const
export type Capability = typeof capabilities[number]
export type Scope = 'NONE'|'OWN'|'TEAM'|'ORG'
export type Grants = Record<Capability,Scope>
export const scopes:Scope[]=['NONE','OWN','TEAM','ORG']
export function preset(role:string):Grants {
 const g=Object.fromEntries(capabilities.map(c=>[c,'NONE'])) as Grants
 if(role==='ADMIN') { for(const c of capabilities) g[c]='ORG'; return g }
 if(role==='MANAGER') {
  for(const c of ['deals.view','deals.create','deals.edit','deals.transition','deals.reopen','deals.archive','deals.assign','deals.export','analytics.view','workflows.view','workflows.draft'] as Capability[]) g[c]='TEAM'
 } else if(role==='ACCOUNT_EXECUTIVE') {
  g['deals.view']='TEAM'
  for(const c of ['deals.create','deals.edit','deals.transition'] as Capability[]) g[c]='OWN'
  g['analytics.view']='OWN'
 } else if(role==='VIEWER') { g['deals.view']='TEAM';g['analytics.view']='TEAM' }
 return g
}
export function validateGrants(input:unknown):Grants {
 if(!input || typeof input!=='object' || Array.isArray(input)) throw new Error('Invalid permissions')
 const obj=input as Record<string,unknown>
 if(Object.keys(obj).some(k=>!capabilities.includes(k as Capability))) throw new Error('Unknown permission')
 const result={} as Grants
 for(const c of capabilities) {
  const v=obj[c]??'NONE'
  if(!scopes.includes(v as Scope)) throw new Error('Invalid scope')
  result[c]=v as Scope
 }
 return result
}
export function permits(grants:Grants, capability:Capability) {return grants[capability]!=='NONE'}
export function scopedDealWhere(scope:Scope,userId:string,teamIds:string[]) {
 if(scope==='ORG') return {}
 if(scope==='OWN') return {ownerId:userId}
 if(scope==='TEAM') return {OR:[{ownerId:userId},{teamId:{in:teamIds}}]}
 return {id:'00000000-0000-0000-0000-000000000000'}
}
