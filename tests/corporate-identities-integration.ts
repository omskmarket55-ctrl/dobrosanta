/** Local-only identity/access checks. The synthetic games and accounts are removed afterwards. */
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {PrismaClient,GameType} from '@prisma/client';
import {encryptPickupSecret,hashPassword,sha256} from '../src/lib/crypto';
const db=new PrismaClient(),base=process.env.E2E_BASE_URL??'http://127.0.0.1:3000';
async function main(){
  assert.ok(['127.0.0.1','localhost'].includes(new URL(base).hostname));assert.ok(['127.0.0.1','localhost'].includes(new URL(process.env.DATABASE_URL!).hostname));
  const users:string[]=[],games:string[]=[];let organizationId:string|undefined;
  async function person(firstName:string){const u=await db.user.create({data:{email:`identity-${randomUUID()}@example.invalid`,passwordHash:hashPassword('Synthetic-Identity-Test'),firstName,lastName:'Проверка',isTestAccount:true,isAdultConfirmed:true,emailVerifiedAt:new Date(),phoneVerifiedAt:new Date()}});users.push(u.id);const token=randomBytes(32).toString('base64url');await db.session.create({data:{userId:u.id,tokenHash:sha256(token),expiresAt:new Date(Date.now()+3600_000)}});return{...u,cookie:'ds_session='+token};}
  async function get(path:string,cookie?:string){const r=await fetch(base+path,{headers:cookie?{Cookie:cookie}:{}});return{status:r.status,data:await r.json(),cache:r.headers.get('cache-control')};}
  try{
    const a=await person('PRIVATE-SENDER'),b=await person('PRIVATE-RECIPIENT'),outsider=await person('PRIVATE-OUTSIDER');
    const org=await db.organization.create({data:{ownerId:a.id,name:'Корпоративная проверка имён'}});organizationId=org.id;
    await db.user.update({where:{id:b.id},data:{corporateOnly:true,corporateOrganizationId:org.id}});
    const season=await db.season.findFirstOrThrow({orderBy:{createdAt:'desc'},include:{budgetTiers:{orderBy:{sortOrder:'asc'}}}});const tier=season.budgetTiers[0];assert.ok(tier);
    async function game(type:GameType,members:typeof a[]){
      const g=await db.game.create({data:{seasonId:season.id,organizationId:type==='CORPORATE'?org.id:null,type,status:'OPEN',title:'Проверка границ имён',allowedTierSlugs:[],registrationEndsAt:new Date(Date.now()+86400_000),drawScheduledAt:new Date(Date.now()+172800_000)}});games.push(g.id);
      const wishes=[];
      for(const p of members){const membership=await db.gameMembership.create({data:{gameId:g.id,userId:p.id}});wishes.push(await db.wish.create({data:{gameId:g.id,membershipId:membership.id,userId:p.id,budgetTierId:tier.id,title:'Тестовое желание',description:'Подарок для проверки границ доступа',status:'ACTIVE',productLinks:[]}}));}
      if(type==='CORPORATE'){const before=await get(`/api/games/${g.id}/dashboard`,members[0].cookie);assert.equal(before.status,200);assert.equal(before.data.giving,null);assert.equal(before.data.receiving,null);}
      const draw=await db.drawRun.create({data:{gameId:g.id,idempotencyKey:randomUUID(),snapshotHash:'identity-test',status:'COMPLETED',totalEligible:2,pairsCreated:1}});
      const pair=await db.pair.create({data:{gameId:g.id,drawRunId:draw.id,budgetTierId:tier.id}});
      const assignments=[];
      for(let i=0;i<2;i++)assignments.push(await db.assignment.create({data:{gameId:g.id,pairId:pair.id,giverId:members[i].id,recipientId:members[1-i].id,wishId:wishes[1-i].id,status:'ASSIGNED',acceptDeadlineAt:new Date(Date.now()+86400_000),shipDeadlineAt:new Date(Date.now()+172800_000)}}));
      await db.game.update({where:{id:g.id},data:{status:'DRAWN'}});
      const secret=encryptPickupSecret('PRIVATE-PICKUP-CODE-'+g.id);await db.pickupSecret.create({data:{assignmentId:assignments[1].id,...secret}});
      return{...g,assignments};
    }
    const corp=await game('CORPORATE',[a,b]),pub=await game('PUBLIC',[a,outsider]);
    for(const [member,partner]of[[a,b],[b,a]]){
      const r=await get(`/api/games/${corp.id}/dashboard`,member.cookie);assert.equal(r.status,200);assert.match(r.cache??'',/no-store/);
      const names={firstName:partner.firstName,lastName:partner.lastName};assert.deepEqual(r.data.giving.recipient,names);assert.ok(!Object.hasOwn(r.data.receiving,'giver'));assert.ok(!Object.hasOwn(r.data.receiving,'giverId'));assert.equal(r.data.giving.status,'ASSIGNED');assert.equal(r.data.receiving.status,'ASSIGNED');assert.equal(r.data.receiving.canViewPickupSecret,member.id===a.id);
      const raw=JSON.stringify(r.data);for(const secret of[partner.email,'PRIVATE-PICKUP-CODE-'+corp.id,'passwordHash','ciphertext','authTag'])if(secret)assert.ok(!raw.includes(secret));
      const pickup=await get(`/api/assignments/${r.data.receiving.id}/pickup`,member.cookie);assert.equal(pickup.status,member.id===a.id?200:404);if(pickup.status===200){assert.equal(pickup.data.pickupCode,'PRIVATE-PICKUP-CODE-'+corp.id);assert.equal(pickup.data.storageUntil,null);assert.match(pickup.cache??'',/no-store/);}
    }
    const hidden=await get(`/api/games/${pub.id}/dashboard`,a.cookie);assert.equal(hidden.status,200);assert.ok(!Object.hasOwn(hidden.data.giving,'recipient'));assert.ok(!Object.hasOwn(hidden.data.receiving,'giver'));assert.ok(!Object.hasOwn(hidden.data.receiving,'giverId'));assert.ok(!JSON.stringify(hidden.data).includes(outsider.firstName));assert.ok(!JSON.stringify(hidden.data).includes('PRIVATE-PICKUP-CODE-'+pub.id));
    assert.equal((await get(`/api/games/${corp.id}/dashboard`)).status,401);assert.equal((await get(`/api/games/${corp.id}/dashboard`,outsider.cookie)).status,403);
    await db.gameMembership.update({where:{gameId_userId:{gameId:corp.id,userId:b.id}},data:{status:'REMOVED'}});assert.equal((await get(`/api/games/${corp.id}/dashboard`,b.cookie)).status,403);
    assert.equal((await get(`/api/assignments/${pub.assignments[1].id}/pickup`,a.cookie)).status,403);
    console.log('PASS identity API: corporate recipient name and immediate existing pickup data, hidden giver in receiving DTO, public anonymity and pickup gates, membership isolation, removed-member rejection and no-store');
  }finally{
    await db.assignment.deleteMany({where:{gameId:{in:games}}});await db.pair.deleteMany({where:{gameId:{in:games}}});await db.drawRun.deleteMany({where:{gameId:{in:games}}});await db.wish.deleteMany({where:{gameId:{in:games}}});await db.game.deleteMany({where:{id:{in:games}}});if(organizationId)await db.organization.delete({where:{id:organizationId}});await db.user.deleteMany({where:{id:{in:users}}});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());
