import assert from 'node:assert/strict';
const base=process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
class Client {
  cookies=new Map();
  async req(path, data, method=data?'POST':'GET') {
    const r=await fetch(base+path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),Cookie:[...this.cookies].map(([k,v])=>`${k}=${v}`).join('; ')},body:data?JSON.stringify(data):undefined});
    for(const c of r.headers.getSetCookie()){const [pair]=c.split(';');const i=pair.indexOf('=');this.cookies.set(pair.slice(0,i),pair.slice(i+1));}
    const text=await r.text();let json;try{json=JSON.parse(text);}catch{json=text;}
    return {status:r.status,data:json};
  }
}
const owner=new Client(),admin=new Client();
assert.equal((await owner.req('/api/auth/login',{email:'organizer@dobrosanta.local',password:'DobroSanta2026!'})).status,200);
assert.equal((await admin.req('/api/auth/login',{email:'admin@dobrosanta.local',password:'DobroSanta2026!'})).status,200);
const suffix=Date.now();
const created=await owner.req('/api/org/games',{planCode:'TEAM',organizationName:`Корпоративный тест ${suffix}`,inn:'7701234567',kpp:'770101001',legalAddress:'г. Москва, Тестовый офис',docsEmail:'test@example.invalid',contactName:'Тестовый организатор',gameTitle:`Тест настроек ${suffix}`,deliveryMode:'HYBRID'});
assert.equal(created.status,201);const game=created.data.game;
assert.equal((await admin.req(`/api/admin/companies/${created.data.organization.id}`,{action:'grant_tariff',reason:'Тест закрытой игры',gameId:game.id,planCode:'TEAM',expiresAt:new Date(Date.now()+30*86400000).toISOString()},'PATCH')).status,200);
const api=`/api/org/games/${game.id}`;
const initial=(await owner.req(api)).data;
const tiers=initial.budgetTiers;
const settings={action:'configure_game',title:game.title,welcomeText:'Закрытая игра без подтверждений контактов',allowedTierSlugs:[tiers[1].slug],allowedProviders:['WILDBERRIES'],officeAddress:'Переговорная 5',registrationEndsAt:new Date(Date.now()+7*86400000).toISOString(),drawScheduledAt:new Date(Date.now()+8*86400000).toISOString()};
assert.equal((await owner.req(api,settings,'PATCH')).status,200);
const input={firstName:'Тестовый',lastName:'Сотрудник',password:'CorporateTest2026!',consentPdn:true,consentRules:true,consentAge18:true,inviteToken:game.inviteTokenPreview};
assert.equal((await new Client().req('/api/auth/register',input)).status,422,'Public registration still requires contacts');
assert.equal((await new Client().req('/api/auth/register-corporate',{...input,inviteToken:'invalid_invite_token_123456789'})).status,404);
const people=[];
for(let i=0;i<4;i++){
  const client=new Client();const r=await client.req('/api/auth/register-corporate',{...input,firstName:`Участник ${i+1}`});assert.equal(r.status,201,JSON.stringify(r.data));assert.ok(r.data.login);assert.equal(r.data.sandboxOtpCode,undefined);
  const me=(await client.req('/api/me')).data;assert.equal(me.user.email,null);assert.equal(me.user.phone,null);assert.equal(me.user.emailVerifiedAt,null);assert.equal(me.user.phoneVerifiedAt,null);assert.equal(me.user.corporateOnly,true);assert.ok(me.memberships.some(m=>m.gameId===game.id));
  assert.equal((await client.req('/api/org/games',{})).status,403);
  people.push({client,login:r.data.login});
}
const payload={budgetTierId:tiers[1].id,title:'Подарок для закрытой игры',description:'Небольшой тестовый подарок для проверки настроек',pickupPoint:{provider:'WILDBERRIES',city:'Москва',region:'Москва',address:'Тестовый ПВЗ Wildberries'}};
assert.equal((await people[0].client.req(`/api/games/${game.id}/wish`,{...payload,budgetTierId:tiers[0].id})).status,422);
assert.equal((await people[0].client.req(`/api/games/${game.id}/wish`,{...payload,pickupPoint:{...payload.pickupPoint,provider:'OZON'}})).status,422);
for(const p of people){const r=await p.client.req(`/api/games/${game.id}/wish`,payload);assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.wish.status,'ACTIVE');}
const dashboard=(await owner.req(api)).data;assert.equal(dashboard.drawPreview.totalEligible,4);assert.equal(dashboard.drawPreview.totalExpectedPairs,2);
const member=dashboard.participants.find(p=>p.login===people[0].login);
assert.equal((await admin.req(`${api}?adminMode=view`,{action:'delete_wish',wishId:member.wishId},'PATCH')).status,403);
assert.equal((await owner.req(api,{action:'delete_wish',wishId:member.wishId},'PATCH')).status,200);
assert.equal((await people[0].client.req(`/api/games/${game.id}/dashboard`)).data.myWish,null);
assert.equal((await people[0].client.req(`/api/games/${game.id}/wish`,payload)).status,200);
assert.equal((await people[0].client.req(`/api/games/${game.id}/wish`,undefined,'DELETE')).status,200);
assert.equal((await people[0].client.req(`/api/games/${game.id}/wish`,payload)).status,200);
const reset=await owner.req(api,{action:'reset_password',membershipId:member.membershipId},'PATCH');assert.equal(reset.status,200);assert.ok(reset.data.password.length>=12);
assert.equal((await people[0].client.req('/api/me')).data.user,null);
assert.equal((await people[0].client.req('/api/auth/login',{email:people[0].login,password:input.password})).status,401);
assert.equal((await people[0].client.req('/api/auth/login',{email:reset.data.login,password:reset.data.password})).status,200);
const publicId=(await owner.req('/api/public/stats')).data.publicGame.id;
assert.equal((await people[0].client.req(`/api/games/${publicId}/wish`,payload)).status,403);
const foreign=(await owner.req('/api/org/games')).data.organizations.find(o=>o.id!==created.data.organization.id&&o.games.length);
assert.ok(foreign);assert.equal((await people[0].client.req(`/api/games/${foreign.games[0].id}/join`,{inviteToken:foreign.games[0].inviteTokenPreview})).status,403);
assert.equal((await owner.req(api,{...settings,allowedProviders:['CORPORATE_OFFLINE']},'PATCH')).status,409,'Cannot invalidate existing applications');
const closed={...settings,registrationEndsAt:new Date(Date.now()-60000).toISOString()};assert.equal((await owner.req(api,closed,'PATCH')).status,200);
assert.equal((await new Client().req('/api/auth/register-corporate',input)).status,409);
assert.equal((await people[0].client.req(`/api/games/${game.id}/wish`,payload)).status,409);
assert.equal((await owner.req(api,settings,'PATCH')).status,200);
assert.equal((await owner.req(api,{action:'run_draw'},'PATCH')).status,200);
assert.equal((await owner.req(api,settings,'PATCH')).status,409);
for(const p of people){
  const d=(await p.client.req(`/api/games/${game.id}/dashboard`)).data;p.assignment=d.giving.id;
  assert.equal((await p.client.req(`/api/assignments/${p.assignment}/action`,{action:'accept'})).status,200);
  assert.equal((await p.client.req(`/api/assignments/${p.assignment}/action`,{action:'shipped',provider:'WILDBERRIES',maskedOrderRef:'WB-TEST-ORDER',evidenceNote:'Тестовое подтверждение заказа WB'})).status,200);
  assert.equal((await p.client.req(`/api/assignments/${p.assignment}/action`,{action:'arrived',storageUntil:new Date(Date.now()+3*86400000).toISOString(),pickupCode:'WB-TEST-CODE',evidenceNote:'Тестовое прибытие WB'})).status,200);
}
for(const p of people){const d=(await p.client.req(`/api/games/${game.id}/dashboard`)).data;assert.equal((await p.client.req(`/api/assignments/${d.receiving.id}/pickup`)).status,403);}
const evidences=(await admin.req('/api/admin/overview')).data.pendingEvidences.filter(e=>people.some(p=>p.assignment===e.assignment.id));
for(const e of evidences)assert.equal((await admin.req('/api/admin/moderation',{action:'verify_evidence',evidenceId:e.id,decision:'APPROVED'})).status,200);
for(const p of people){const d=(await p.client.req(`/api/games/${game.id}/dashboard`)).data;assert.equal(d.receiving.canViewPickupSecret,true);assert.equal((await p.client.req(`/api/assignments/${d.receiving.id}/pickup`)).status,200);}
console.log('PASS corporate: contact-free invite signup, login/reset with session revocation, budgets/providers, removal/resubmission, deadlines, 4-person draw and WB shipment/arrival/verified pickup release');
