import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import { writeFile } from 'node:fs/promises';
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
  people.push({client,login:r.data.login,userId:me.user.id,firstName:me.user.firstName,lastName:me.user.lastName});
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
const exchangeApi=`/api/org/games/${game.id}/exchange`;
assert.equal((await new Client().req(exchangeApi)).status,401);
assert.equal((await people[0].client.req(exchangeApi)).status,403,'Employee cannot inspect full corporate pairings');
assert.equal((await people[0].client.req(`/api/org/games/${foreign.games[0].id}/exchange`)).status,403,'Foreign corporate games remain isolated');
assert.equal((await admin.req(`/api/org/games/${publicId}/exchange`)).status,404,'Public-game addresses are outside organizer access');
let orgExchange=(await owner.req(exchangeApi)).data;assert.equal(orgExchange.pairs.length,2);assert.equal(orgExchange.pairs.flatMap(p=>p.assignments).length,4);assert.equal(orgExchange.access.canEdit,true);
for(const pair of orgExchange.pairs){assert.equal(pair.assignments.length,2);assert.equal(pair.assignments[0].giver.id,pair.assignments[1].recipient.id);assert.equal(pair.assignments[1].giver.id,pair.assignments[0].recipient.id);for(const g of pair.assignments){assert.equal(g.pickupPoint.address,payload.pickupPoint.address);assert.equal(g.status,'ASSIGNED');assert.equal(g.giver.phone,null);}}
const gifts=orgExchange.pairs.flatMap(p=>p.assignments),firstGift=gifts.find(g=>g.giver.id===people[0].userId),secondGift=gifts.find(g=>g.giver.id===people[1].userId),adminGift=gifts.find(g=>g.giver.id===people[3].userId);
for(const p of people){
  const d=(await p.client.req(`/api/games/${game.id}/dashboard`)).data;
  const giving=gifts.find(g=>g.giver.id===p.userId);
  const recipient=people.find(person=>person.userId===giving.recipient.id);
  assert.equal(d.giving.status,'ASSIGNED');assert.equal(d.receiving.status,'ASSIGNED');
  assert.deepEqual(d.giving.recipient,{firstName:recipient.firstName,lastName:recipient.lastName});
  assert.ok(!Object.hasOwn(d.receiving,'giver'));assert.ok(!Object.hasOwn(d.receiving,'giverId'));
  assert.equal(d.receiving.canViewPickupSecret,false,'No pickup data has been added yet');
}
assert.equal((await admin.req(exchangeApi)).data.access.canEdit,false);
assert.equal((await admin.req(exchangeApi+'?adminMode=edit')).data.access.canEdit,true);
assert.equal((await admin.req(exchangeApi+'?adminMode=view',{assignmentId:firstGift.id})).status,403);
assert.equal((await people[0].client.req(exchangeApi,{assignmentId:firstGift.id})).status,403);
assert.equal((await owner.req(`/api/org/games/${foreign.games[0].id}/exchange`,{assignmentId:firstGift.id})).status,404,'Reminder assignment must belong to URL game');
assert.equal((await owner.req(exchangeApi,{assignmentId:firstGift.id})).status,200);
assert.equal((await owner.req(exchangeApi,{assignmentId:firstGift.id})).status,429,'Repeated reminders are limited for a full hour');
const concurrent=await Promise.all([owner.req(exchangeApi,{assignmentId:secondGift.id}),owner.req(exchangeApi,{assignmentId:secondGift.id})]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,429]);
assert.equal((await admin.req(exchangeApi+'?adminMode=edit',{assignmentId:adminGift.id})).status,200);
assert.ok((await people[0].client.req('/api/me')).data.notifications.some(n=>n.type==='ORGANIZER_REMINDER'));

assert.equal((await owner.req(api,settings,'PATCH')).status,409);
const qr = await QRCode.toDataURL('DOBROSANTA-PICKUP-TEST');
for(const p of people){
  const d=(await p.client.req(`/api/games/${game.id}/dashboard`)).data;p.assignment=d.giving.id;p.receiving=d.receiving.id;p.pairId=d.giving.pair.id;
  assert.equal((await p.client.req(`/api/assignments/${p.assignment}/action`,{action:'accept'})).status,200);
  const detailApi=`/api/assignments/${p.assignment}/pickup-details`;
  assert.equal((await new Client().req(detailApi)).status,401);
  assert.equal((await owner.req(detailApi)).status,403);
  assert.equal((await owner.req(detailApi,{pickupCode:'FORBIDDEN'})).status,403);
  assert.equal((await p.client.req(detailApi,{pickupCode:'',pickupQr:null})).status,200,'Both fields are optional');
  assert.equal((await p.client.req(detailApi,{pickupQr:'data:image/svg+xml;base64,PHN2Zy8+'})).status,422);
  if(p===people[0]){
    const saved=await p.client.req(detailApi,{pickupCode:'WB-QR-CODE',pickupQr:qr});assert.equal(saved.status,200);assert.equal(saved.data.pickupQr,qr);
    const hour=new Date(saved.data.serverTime).getUTCHours();assert.equal(Boolean(saved.data.warning),(hour+3)%24>=16);
    const edited=await p.client.req(detailApi,{pickupCode:'WB-NEW-CODE'});assert.equal(edited.data.pickupQr,qr);assert.equal(edited.data.qrExpiresAt,saved.data.qrExpiresAt);
    const dash=(await p.client.req(`/api/games/${game.id}/dashboard`)).data;assert.ok(!JSON.stringify(dash).includes(qr));assert.ok(!JSON.stringify(dash).includes('WB-NEW-CODE'));
    const recipient=people.find(person=>person.userId===gifts.find(g=>g.id===p.assignment).recipient.id);
    const early=(await recipient.client.req(`/api/assignments/${p.assignment}/pickup`));assert.equal(early.status,200);assert.equal(early.data.pickupCode,'WB-NEW-CODE');assert.equal(early.data.pickupQr,qr);assert.equal(early.data.storageUntil,null);
  }
  assert.equal((await p.client.req(`/api/assignments/${p.assignment}/action`,{action:'shipped',provider:'WILDBERRIES',maskedOrderRef:'WB-TEST-ORDER'})).status,200,'Shipping needs no prepayment field');
  assert.equal((await p.client.req(`/api/assignments/${p.assignment}/action`,{action:'arrived',storageUntil:new Date(Date.now()+3*86400000).toISOString(),evidenceNote:'Тестовое прибытие WB'})).status,200,'Arrival needs neither QR nor text code');
  if(p===people[0]){const own=(await p.client.req(detailApi)).data;assert.equal(own.pickupQr,qr);assert.equal(own.pickupCode,'WB-NEW-CODE');}
}
for(const p of people){assert.equal((await p.client.req(`/api/assignments/${p.receiving}/pickup`)).status,200,'Corporate pickup does not wait for either evidence approval');}
const evidences=(await admin.req('/api/admin/overview')).data.pendingEvidences.filter(e=>people.some(p=>p.assignment===e.assignment.id));
for(const e of evidences)assert.equal((await admin.req('/api/admin/moderation',{action:'verify_evidence',evidenceId:e.id,decision:'APPROVED'})).status,200);
for(const p of people){const d=(await p.client.req(`/api/games/${game.id}/dashboard`)).data;assert.equal(d.receiving.canViewPickupSecret,true);assert.equal((await p.client.req(`/api/assignments/${p.receiving}/pickup`)).status,200);}
const giver=people[0],recipient=people.find(p=>p.receiving===giver.assignment),detailApi=`/api/assignments/${giver.assignment}/pickup-details`;
orgExchange=(await owner.req(exchangeApi)).data;
const orgGift=orgExchange.pairs.flatMap(p=>p.assignments).find(g=>g.id===giver.assignment);assert.equal(orgGift.giver.id,giver.userId);assert.equal(orgGift.recipient.id,recipient.userId);assert.equal(orgGift.pickup.hasQr,true);assert.equal(orgGift.pickup.hasCode,true);assert.ok(orgGift.pickup.qrExpiresAt);assert.ok(orgGift.shippedAt);assert.ok(orgGift.arrivedAt);assert.ok(orgGift.verifiedAt);assert.ok(orgGift.releasedAt);assert.equal(orgGift.order.maskedOrderRef,'WB-TEST-ORDER');
const orgJson=JSON.stringify(orgExchange);for(const secret of [qr,'WB-NEW-CODE','ciphertext','authTag','passwordHash'])assert.ok(!orgJson.includes(secret),'Organizer DTO must omit '+secret.slice(0,20));
const readyGift=orgExchange.pairs.flatMap(p=>p.assignments).find(g=>g.giver.id===people[2].userId);
assert.equal((await owner.req(exchangeApi,{assignmentId:readyGift.id})).status,200);
const readyRecipient=people.find(p=>p.userId===readyGift.recipient.id);assert.ok((await readyRecipient.client.req('/api/me')).data.notifications.some(n=>n.type==='ORGANIZER_REMINDER'&&n.title.includes('получении')));

assert.equal((await recipient.client.req(detailApi)).status,403,'Recipient uses guarded /pickup, not giver edit endpoint');
assert.equal((await giver.client.req(`/api/assignments/${giver.assignment}/pickup`)).status,403,'Giver cannot use recipient endpoint');
assert.equal((await giver.client.req(detailApi,{pickupQr:qr,pickupCode:'UPDATED-AFTER-RELEASE'})).status,200);
let revealed=(await recipient.client.req(`/api/assignments/${giver.assignment}/pickup`)).data;assert.equal(revealed.pickupQr,qr);assert.equal(revealed.pickupCode,'UPDATED-AFTER-RELEASE');
assert.equal((await giver.client.req(`/api/games/${game.id}/dashboard`)).data.giving.status,'RELEASED','Updating QR must not reset verified state');
assert.equal((await giver.client.req(detailApi,{pickupQr:null})).status,200);
revealed=(await recipient.client.req(`/api/assignments/${giver.assignment}/pickup`)).data;assert.equal(revealed.pickupQr,null);assert.equal(revealed.pickupCode,'UPDATED-AFTER-RELEASE');
assert.equal((await giver.client.req(detailApi,{pickupQr:qr})).status,200);
const notification=(await recipient.client.req('/api/me')).data.notifications.find(n=>n.type==='PICKUP_DETAILS_UPDATED');assert.ok(notification);assert.ok(!JSON.stringify(notification).includes(qr));assert.ok(!JSON.stringify(notification).includes('UPDATED-AFTER-RELEASE'));
const ticket=await recipient.client.req('/api/tickets',{category:'INVALID_CODE',subject:'Тест блокировки выдачи',message:'Проверяем запрет доступа к данным во время обращения',pairId:giver.pairId});assert.equal(ticket.status,201);
assert.equal((await recipient.client.req(`/api/assignments/${giver.assignment}/pickup`)).status,403);
assert.equal((await giver.client.req(detailApi,{pickupQr:qr})).status,409);
assert.equal((await owner.req(exchangeApi,{assignmentId:giver.assignment})).status,409,'No reminders while a pair is held');

if(process.env.PICKUP_E2E_ACCESS_FILE) await writeFile(process.env.PICKUP_E2E_ACCESS_FILE,JSON.stringify({gameId:game.id,ownerCookies:[...owner.cookies],adminCookies:[...admin.cookies],allPeople:people.map(p=>({userId:p.userId,login:p.login,assignment:p.assignment,receiving:p.receiving,pairId:p.pairId,cookies:[...p.client.cookies]})),people:people.filter(p=>p.pairId!==giver.pairId).map(p=>({assignment:p.assignment,receiving:p.receiving,cookies:[...p.client.cookies]}))}),{mode:0o600});
console.log('PASS pickup: optional fields, immediate corporate QR/code before arrival or approval, shipping without prepayment, arrival preservation, IDOR, updates, removal, notifications and hold protection');
console.log('PASS corporate: contact-free invite signup, login/reset with session revocation, budgets/providers, removal/resubmission, deadlines, 4-person draw and WB shipment/arrival/verified pickup release');

console.log('PASS organizer: real reciprocal pairs, addresses and orders, code-free DTO, owner/staff access and tenant isolation, read-only admin mode, correct reminder recipient, atomic deduplication and hold protection');
