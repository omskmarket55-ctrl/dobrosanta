/** Local-only directory checks using existing corporate fixtures and temporary staff accounts. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes,randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { hashPassword,sha256 } from '../src/lib/crypto';
const db=new PrismaClient();
const base=process.env.E2E_BASE_URL??'http://127.0.0.1:3000';
const forbidden=new Set(['passwordHash','tokenHash','codeHash','ciphertext','authTag','iv','fileRef','ipHash','rawPayload','passwordCipher','passwordIv','passwordAuthTag']);
function noSecrets(value:unknown){if(!value||typeof value!=='object')return;for(const [key,v]of Object.entries(value)){assert.ok(!forbidden.has(key),'Private field exposed: '+key);noSecrets(v);}}
async function main(){
  assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));assert.ok(['127.0.0.1','localhost'].includes(new URL(process.env.DATABASE_URL!).hostname));
  const fixture=JSON.parse(await readFile(process.env.PICKUP_E2E_ACCESS_FILE!,'utf8'));
  const cookie=(v:Array<[string,string]>)=>v.map(([k,v])=>`${k}=${v}`).join('; ');
  const createdUsers:string[]=[],consentIds:string[]=[];
  async function get(path:string,session?:string){const r=await fetch(base+path,{headers:session?{Cookie:session}:{}});const data=await r.json();return{status:r.status,data,cache:r.headers.get('cache-control')};}
  async function staff(role:'MODERATOR'|'FINANCE'){
    const user=await db.user.create({data:{email:`directory-${randomUUID()}@example.invalid`,passwordHash:hashPassword('Synthetic-Staff-Only'),firstName:'Проверка',lastName:role,role,isTestAccount:true,isAdultConfirmed:true}});createdUsers.push(user.id);
    const token=randomBytes(32).toString('base64url');await db.session.create({data:{userId:user.id,tokenHash:sha256(token),expiresAt:new Date(Date.now()+3600_000)}});return'ds_session='+token;
  }
  try{
    const admin=cookie(fixture.adminCookies),owner=cookie(fixture.ownerCookies),employee=cookie(fixture.people[0].cookies),moderator=await staff('MODERATOR'),finance=await staff('FINANCE');
    const me=await get('/api/me',employee);const id=me.data.user.id;assert.ok(id);
    const list='/api/admin/participants',detail=`${list}/${id}`;
    for(const [session,status]of[[undefined,401],[owner,403],[employee,403],[finance,403]]as const){assert.equal((await get(list,session)).status,status);assert.equal((await get(detail,session)).status,status);assert.equal((await get(detail+'?section=exchanges',session)).status,status);}
    for(const session of[admin,moderator]){const r=await get(list,session);assert.equal(r.status,200);assert.match(r.cache??'',/no-store/);noSecrets(r.data);assert.ok(r.data.total>=r.data.rows.length);assert.ok(r.data.rows.length<=25);if(r.data.nextCursor){const next=await get(list+'?cursor='+r.data.nextCursor,session);assert.equal(next.status,200);assert.equal(new Set([...r.data.rows,...next.data.rows].map(p=>p.id)).size,r.data.rows.length+next.data.rows.length);}}
    assert.equal((await get(list+'?cursor=invalid',admin)).status,422);assert.equal((await get(list+'?q='+encodeURIComponent('x'.repeat(101)),admin)).status,422);
    const target=await db.user.findUniqueOrThrow({where:{id},select:{id:true,login:true,firstName:true,lastName:true}});
    const searched=await get(list+'?q='+encodeURIComponent(target.login!),admin);assert.equal(searched.status,200);assert.ok(searched.data.rows.some((p:{id:string})=>p.id===id));
    const filtered=await get(list+'?kind=corporate&wish=yes',admin);assert.ok(filtered.data.rows.every((p:{corporateOnly:boolean;_count:{wishes:number}})=>p.corporateOnly&&p._count.wishes>0));
    const beforeWishes=await db.wish.findMany({where:{userId:id},select:{id:true,status:true,updatedAt:true}});
    const profile=await get(detail,admin);assert.equal(profile.status,200);assert.equal(profile.data.participant.id,id);assert.ok(profile.data.counts.wishes>0);noSecrets(profile.data);
    for(const section of['games','wishes','exchanges','orders','tickets','companies','consents']){
      const r=await get(detail+'?section='+section,admin);assert.equal(r.status,200,section);assert.equal(r.data.section,section);assert.ok(Array.isArray(r.data.rows));noSecrets(r.data);
      if(section==='wishes')assert.ok(r.data.rows.some((w:{game:{id:string}})=>w.game.id===fixture.gameId));
      if(section==='exchanges'){assert.ok(r.data.rows.length>0);for(const p of r.data.rows){assert.ok(p.assignments.some((a:{giver:{id:string};recipient:{id:string}})=>a.giver.id===id||a.recipient.id===id));for(const g of p.assignments){assert.ok(g.giver.name&&g.recipient.name);assert.ok(g.pickupPoint?.address);}}}
    }
    assert.equal((await get(detail,moderator)).status,200);assert.equal((await get(list+'/'+randomUUID(),admin)).status,404);assert.equal((await get(list+'/invalid',admin)).status,422);assert.equal((await get(detail+'?section=secrets',admin)).status,422);
    const data=Array.from({length:28},()=>({id:randomUUID(),userId:id,type:'GAME_RULES',version:'directory-pagination-test',accepted:true}));consentIds.push(...data.map(x=>x.id));await db.consent.createMany({data});
    const page=await get(detail+'?section=consents',admin);assert.equal(page.data.rows.length,25);assert.ok(page.data.nextCursor);const next=await get(detail+'?section=consents&cursor='+page.data.nextCursor,admin);assert.ok(next.data.rows.length>0);assert.equal(new Set([...page.data.rows,...next.data.rows].map(r=>r.id)).size,page.data.rows.length+next.data.rows.length);
    assert.deepEqual(await db.wish.findMany({where:{userId:id},select:{id:true,status:true,updatedAt:true}}),beforeWishes,'Viewing cards must not modify wishes');
    assert.ok(await db.auditLog.count({where:{action:'ADMIN_PARTICIPANT_VIEWED',entityId:id}}));
    console.log('PASS participants API: staff RBAC including finance exclusion, all-account directory, search/filters, stable pagination, full wishes/games/pairs/orders/support/consent sections, no secrets, read-only business data and audited views');
  }finally{
    await db.consent.deleteMany({where:{id:{in:consentIds}}});await db.auditLog.deleteMany({where:{actorId:{in:createdUsers}}});await db.user.deleteMany({where:{id:{in:createdUsers}}});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());
