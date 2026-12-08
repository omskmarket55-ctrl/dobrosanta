import { createRequire } from 'node:module';
import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const load = createRequire(import.meta.url);
const { chromium } = load('playwright');
const db=new PrismaClient();
(async()=>{
assert.ok(process.env.REDRAW_E2E_ACCESS_FILE, 'Set REDRAW_E2E_ACCESS_FILE via the local integration test');
assert.ok(['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname));
const f=JSON.parse(fs.readFileSync(process.env.REDRAW_E2E_ACCESS_FILE,'utf8')),base=f.base,out=process.env.E2E_SCREENSHOTS_DIR??'/tmp/dobrosanta-corporate-redraw';fs.mkdirSync(out,{recursive:true});assert.equal(new URL(base).hostname,'127.0.0.1');
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox']});
async function context(cookie){const c=await b.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});await c.addCookies([{name:'ds_session',value:cookie.split('=')[1],url:base}]);return c;}
try{
const c=await context(f.ownerCookie),p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));const url=base+'/org/'+f.gameId;await p.goto(url);const button=p.getByRole('button',{name:'Повторить жеребьёвку',exact:true});await button.waitFor();assert.equal(await button.isEnabled(),true);
assert.ok(parseFloat(await p.locator('.ox .gift-title').first().evaluate(e=>getComputedStyle(e).fontSize))>=14);
assert.ok(parseFloat(await p.locator('.ox .pair-names').first().evaluate(e=>getComputedStyle(e).fontSize))>=15);
const before=await db.drawRun.count({where:{gameId:f.gameId}});const modal=p.getByRole('dialog',{name:'Провести жеребьёвку заново?'});
await button.click();await modal.waitFor();assert.ok((await modal.innerText()).includes('Участников с заявками: 7'));await modal.getByRole('button',{name:'Оставить текущие пары',exact:true}).click();assert.equal(await db.drawRun.count({where:{gameId:f.gameId}}),before);
await button.click();await p.keyboard.press('Escape');assert.equal(await modal.count(),0);assert.equal(await db.drawRun.count({where:{gameId:f.gameId}}),before);
for(const width of[320,390,768,1440]){await p.setViewportSize({width,height:1000});await p.evaluate(()=>document.fonts.ready);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflow '+width);if([390,1440].includes(width))await p.locator('.ox').screenshot({path:out+`/exchange-${width}.png`,style:'.navbar{display:none!important}'});await button.click();await modal.waitFor();const bounds=await modal.boundingBox();assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,'modal overflow '+width);if([390,1440].includes(width))await modal.screenshot({path:out+`/confirmation-${width}.png`});await modal.getByRole('button',{name:'Оставить текущие пары',exact:true}).click();}
await button.click();const response=p.waitForResponse(r=>r.url().includes('/api/org/games/'+f.gameId)&&r.request().method()==='PATCH');await modal.getByRole('button',{name:'Подтвердить повторную жеребьёвку',exact:true}).click();assert.equal((await response).status(),200);await p.getByText('Повторная жеребьёвка завершена.',{exact:false}).first().waitFor();await button.waitFor();assert.equal(await db.drawRun.count({where:{gameId:f.gameId}}),before+1);await p.locator('.ox .pair').first().waitFor();assert.equal(await p.locator('.ox .pair').count(),3);
await p.getByRole('button',{name:/^Участники/}).click();await p.getByRole('heading',{name:'Участники и заявки',exact:true}).waitFor();assert.ok(!(await p.locator('main').innerText()).includes('CANCELLED'));await p.getByRole('button',{name:'Жеребьёвка и доставка',exact:true}).click();await button.waitFor();
// A purchase created while the confirmation is open must be rejected in place.
await button.click();const assignment=await db.assignment.findFirstOrThrow({where:{gameId:f.gameId,status:'ASSIGNED'}});await db.giftOrder.create({data:{assignmentId:assignment.id,provider:'CORPORATE_OFFLINE',maskedOrderRef:'UI-RACE'}});
try {const denied=p.waitForResponse(r=>r.url().includes('/api/org/games/'+f.gameId)&&r.request().method()==='PATCH');await modal.getByRole('button',{name:'Подтвердить повторную жеребьёвку',exact:true}).click();assert.equal((await denied).status(),409);await modal.getByRole('alert').waitFor();assert.equal(await db.drawRun.count({where:{gameId:f.gameId}}),before+1);await modal.getByRole('button',{name:'Оставить текущие пары',exact:true}).click();assert.equal(await button.isDisabled(),true);assert.ok((await p.locator('#redraw-unavailable').innerText()).includes('до оформления'));} finally {await db.giftOrder.delete({where:{assignmentId:assignment.id}});}
const staff=await context(f.staffCookie),sp=await staff.newPage();await sp.goto(url);await sp.locator('.ox .pair').first().waitFor();assert.equal(await sp.getByRole('button',{name:'Повторить жеребьёвку',exact:true}).count(),0);await sp.goto(url+'?adminMode=edit');await sp.getByRole('button',{name:'Повторить жеребьёвку',exact:true}).waitFor();
assert.deepEqual(errors,[]);console.log('PASS redraw browser: increased fonts, desktop/mobile layouts 320–1440, modal counts/cancel/Escape, confirmed real redraw and refreshed participants, purchase recheck in an open dialog, read-only admin mode, zero JS errors');
} finally {await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.$disconnect());
