/** Local-only acquiring regression: no bank requests and no real payments. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { computeTBankToken } from '../src/lib/tbank';
import { encryptPickupSecret } from '../src/lib/crypto';
const db = new PrismaClient();
const base = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
const syntheticPassword = 'SYNTHETIC-BANK-SECRET-FOR-LOCAL-TEST';
const defaultSettings = { mode: 'sandbox', enabled: true, corporateEnabled: true, charityEnabled: true, terminalKey: '', password: '', receiptsEnabled: false, donationReceipts: false, taxation: '', tax: 'none' };
async function main() {
  assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname)); assert.ok(['127.0.0.1', 'localhost'].includes(new URL(process.env.DATABASE_URL!).hostname));
  const fixture = JSON.parse(await readFile(process.env.PICKUP_E2E_ACCESS_FILE!, 'utf8'));
  const cookie = (v: Array<[string,string]>) => v.map(([k,v])=>`${k}=${v}`).join('; ');
  async function req(path: string, data?: unknown, session?: Array<[string,string]>) { const r = await fetch(base + path, { method: data === undefined ? 'GET' : 'POST', headers: { ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...(session ? { Cookie: cookie(session) } : {}) }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) }); const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; } return { status: r.status, data: json }; }
  const settingsPath = '/api/admin/acquiring-settings';
  const previous = await db.acquiringSettings.findUnique({ where: { id: 'tbank' } });
  const save = (patch: Record<string,unknown> = {}) => req(settingsPath, { ...defaultSettings, ...patch }, fixture.adminCookies);
  async function webhook(paymentId: string, orderId: string, amount: number, patch: Record<string,unknown> = {}, secret = 'DemoTerminalPassword', key = 'DemoTerminalKey') {
    const data: Record<string,unknown> = { TerminalKey: key, PaymentId: paymentId, OrderId: orderId, Amount: amount, Status: 'CONFIRMED', Success: true, ...patch }; data.Token = computeTBankToken(data, secret); return req('/api/webhooks/tbank', data);
  }
  try {
    assert.equal((await req(settingsPath)).status,401); assert.equal((await req(settingsPath,undefined,fixture.ownerCookies)).status,403);
    assert.equal((await req(settingsPath,defaultSettings,fixture.ownerCookies)).status,403);
    assert.equal((await save()).status,200);
    assert.equal((await req('/api/charity')).data.paymentsEnabled,true);
    const beforeDonation = (await req('/api/charity')).data.summary;
    const donation = await req('/api/charity',{amountKopecks:10000,acceptOffer:true}); assert.equal(donation.status,201);
    const url = new URL(donation.data.paymentUrl), paymentId=url.searchParams.get('paymentId')!, orderId=url.searchParams.get('orderId')!;
    assert.equal((await webhook('unknown-payment',orderId,10000)).status,403);
    assert.equal((await webhook(paymentId,orderId,20000)).status,403);
    assert.equal((await webhook(paymentId,orderId,10000,{Success:false})).status,403);
    const callbacks = await Promise.all(Array.from({length:3},()=>webhook(paymentId,orderId,10000))); assert.ok(callbacks.every(r=>r.status===200));
    const payment = await db.payment.findUniqueOrThrow({where:{paymentId}}); assert.equal(payment.status,'CONFIRMED'); assert.ok(!JSON.stringify(payment.rawPayload).includes('Token'));
    assert.equal(await db.auditLog.count({where:{action:'TBANK_PAYMENT_CONFIRMED',entityId:payment.orderId}}),1);
    assert.equal((await req('/api/charity')).data.summary.collectedKopecks, beforeDonation.collectedKopecks + 10000);
    await webhook(paymentId,orderId,10000,{Status:'REJECTED',Success:false}); assert.equal((await db.order.findUniqueOrThrow({where:{id:payment.orderId}})).status,'PAID');
    await webhook(paymentId,orderId,10000,{Status:'REFUNDED'}); await webhook(paymentId,orderId,10000); assert.equal((await db.order.findUniqueOrThrow({where:{id:payment.orderId}})).status,'REFUNDED');
    const afterRefund = (await req('/api/charity')).data.summary;
    assert.equal(afterRefund.balanceKopecks, beforeDonation.balanceKopecks, 'Refund is subtracted once');
    assert.equal(afterRefund.refundedKopecks, beforeDonation.refundedKopecks + 10000);
    assert.equal((await save({charityEnabled:false})).status,200); assert.equal((await req('/api/charity',{amountKopecks:10000,acceptOffer:true})).status,503);
    const company = await req('/api/org/games',{planCode:'TEAM', organizationName:'Тест эквайринга '+Date.now(),inn:'7701234567',kpp:'770101001',legalAddress:'Москва, тестовый офис',docsEmail:'test@example.invalid',contactName:'Тестовый организатор',gameTitle:'Тест эквайринга'},fixture.ownerCookies); assert.equal(company.status,201);
    const gameId=company.data.game.id;
    assert.equal((await req(`/api/org/games/${gameId}/payment`,{},fixture.people[0].cookies)).status,403);
    const invoice=await req(`/api/org/games/${gameId}/invoice`,{},fixture.ownerCookies); assert.equal(invoice.status,200);
    const links=await Promise.all(Array.from({length:3},()=>req(`/api/org/games/${gameId}/payment`,{},fixture.ownerCookies)));assert.ok(links.every(r=>r.status===200));assert.equal(new Set(links.map(r=>r.data.paymentUrl)).size,1);
    const card=new URL(links[0].data.paymentUrl), cp=card.searchParams.get('paymentId')!, co=card.searchParams.get('orderId')!; assert.ok(co.length<=36);
    const row=await db.payment.findUniqueOrThrow({where:{paymentId:cp}}); assert.equal(row.orderId,invoice.data.order.id); assert.equal(await db.order.count({where:{gameId}}),1);
    const confirmed=await Promise.all(Array.from({length:3},()=>webhook(cp,co,row.amountKopecks))); assert.ok(confirmed.every(r=>r.status===200));
    assert.equal(await db.act.count({where:{orderId:row.orderId}}),1);
    const game=await db.game.findUniqueOrThrow({where:{id:gameId}}); const paid=await db.order.findUniqueOrThrow({where:{id:row.orderId}});assert.equal(game.status,'OPEN');assert.equal(game.tariffExpiresAt!.getTime()-paid.paidAt!.getTime(),30*86400_000);
    const bankSettings={mode:'test',terminalKey:'local-test-terminal',password:syntheticPassword};assert.equal((await save(bankSettings)).status,200);
    const masked=await req(settingsPath,undefined,fixture.adminCookies);assert.equal(masked.data.settings.hasPassword,true);assert.ok(!JSON.stringify(masked.data).includes(syntheticPassword));assert.ok(!JSON.stringify(masked.data).includes('Cipher'));
    const saved=await db.acquiringSettings.findUniqueOrThrow({where:{id:'tbank'}}); const credential=await db.acquiringCredential.findUniqueOrThrow({where:{id:saved.credentialId!}});assert.notEqual(credential.passwordCipher,syntheticPassword);
    assert.equal((await req('/api/payments/sandbox/complete',{orderId:co,paymentId:cp,outcome:'CONFIRMED'})).status,403);
    assert.equal((await webhook(cp,co,row.amountKopecks)).status,403);
    const bankOrder=await db.order.create({data:{orderNumber:'TEST-'+randomUUID().replace(/-/g,'').slice(0,30),type:'DONATION',status:'PENDING',amountKopecks:10000,paymentMethod:'TBANK_CARD'}});
    await db.donation.create({data:{orderId:bankOrder.id,amountKopecks:10000,status:'PENDING'}});
    const bankId='test_'+randomUUID();await db.payment.create({data:{orderId:bankOrder.id,providerOrderId:bankOrder.orderNumber,paymentId:bankId,amountKopecks:10000,status:'NEW',acquiringMode:'test',acquiringCredentialId:saved.credentialId}});
    assert.equal((await save({...bankSettings,password:'ROTATED-SYNTHETIC-SECRET'})).status,200);
    const archived=await webhook(bankId,bankOrder.orderNumber,10000,{},syntheticPassword,'local-test-terminal');assert.equal(archived.status,200);
    assert.equal((await save({...bankSettings,password:'ROTATED-SYNTHETIC-SECRET',donationReceipts:true,taxation:'usn_income'})).status,200);
    assert.equal((await req('/api/charity',{amountKopecks:10000,acceptOffer:true})).status,422);
    const encryptedLive = encryptPickupSecret('SYNTHETIC-LIVE-CALLBACK-ONLY');
    const liveCredential = await db.acquiringCredential.create({data:{mode:'live',terminalKey:'local-live-terminal',passwordCipher:encryptedLive.ciphertext,passwordIv:encryptedLive.iv,passwordAuthTag:encryptedLive.authTag}});
    await db.acquiringSettings.update({where:{id:'tbank'},data:{mode:'live',enabled:false,credentialId:liveCredential.id}});
    const liveBefore = (await req('/api/charity')).data.summary;
    assert.equal((await webhook(bankId,bankOrder.orderNumber,10000,{},syntheticPassword,'local-test-terminal')).status,403);
    const liveOrder=await db.order.create({data:{orderNumber:'LIVE-'+randomUUID().replace(/-/g,'').slice(0,30),type:'DONATION',status:'PENDING',amountKopecks:10000,paymentMethod:'TBANK_CARD'}});
    await db.donation.create({data:{orderId:liveOrder.id,amountKopecks:10000,status:'PENDING'}});
    const liveId='live_'+randomUUID();await db.payment.create({data:{orderId:liveOrder.id,providerOrderId:liveOrder.orderNumber,paymentId:liveId,amountKopecks:10000,status:'NEW',acquiringMode:'live',acquiringCredentialId:liveCredential.id}});
    assert.equal((await webhook(liveId,liveOrder.orderNumber,10000)).status,403,'Simulator secret cannot confirm a live payment');
    assert.equal((await webhook(liveId,liveOrder.orderNumber,10000,{},'SYNTHETIC-LIVE-CALLBACK-ONLY','local-live-terminal')).status,200,'An existing live payment can settle while new payments are disabled');
    assert.equal((await req('/api/charity')).data.summary.collectedKopecks,liveBefore.collectedKopecks+10000);
    const audits=await db.auditLog.findMany({where:{action:'ACQUIRING_SETTINGS_UPDATED'},take:10,orderBy:{createdAt:'desc'}});assert.ok(!JSON.stringify(audits).includes(syntheticPassword));
    assert.equal((await save({mode:'live',terminalKey:'DemoTerminalKey',password:'DemoTerminalPassword'})).status,422);
    console.log('PASS acquiring integration: RBAC, encrypted credentials/rotation, enable switches, exact payment binding, concurrent idempotent callbacks, one act/30-day term, invoice/card same order, failed/refunded late events, simulator isolation, receipt email requirement');
  } finally {
    if(previous)await db.acquiringSettings.upsert({where:{id:'tbank'},create:previous,update:previous});else await db.acquiringSettings.deleteMany({where:{id:'tbank'}});
  }
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());
