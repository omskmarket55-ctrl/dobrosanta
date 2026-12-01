import assert from 'node:assert/strict';
const base=process.env.SEO_BASE_URL ?? 'http://127.0.0.1:3000';
const origin='https://dobrosanta.ru';
const routes=['/','/corporate','/how-it-works','/rules','/charity','/charity/reports','/support','/guides','/guides/secret-santa-draw','/guides/secret-santa-gift-ideas','/guides/secret-santa-for-colleagues','/corporate/office','/corporate/remote','/legal/privacy','/legal/pdn-consent','/legal/terms','/legal/corporate-offer','/legal/charity-offer'];
const attrs=tag=>Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
const titles=new Set(),descriptions=new Set();
for(const path of routes){
 const r=await fetch(base+path);assert.equal(r.status,200,path);const html=await r.text();
 const meta=[...html.matchAll(/<meta\b[^>]*>/g)].map(m=>attrs(m[0]));
 const get=name=>meta.find(a=>a.name===name||a.property===name)?.content;
 const title=html.match(/<title>(.*?)<\/title>/s)?.[1];assert.ok(title?.length>10,path+' title');assert.ok(!titles.has(title),path+' duplicate title');titles.add(title);
 const desc=get('description');assert.ok(desc?.length>=70,path+' description');assert.ok(!descriptions.has(desc),path+' duplicate description');descriptions.add(desc);
 const canonical=[...html.matchAll(/<link\b[^>]*>/g)].map(m=>attrs(m[0])).filter(a=>a.rel==='canonical');assert.equal(canonical.length,1,path+' canonical count');assert.equal(new URL(canonical[0].href).href,new URL(path,origin).href,path+' canonical');
 assert.equal(get('og:url'),canonical[0].href,path+' og:url');assert.equal(get('twitter:card'),'summary_large_image');assert.ok(!get('robots')?.includes('noindex'),path+' unexpectedly noindex');
 assert.equal((html.match(/<h1(?:\s|>)/g)||[]).length,1,path+' H1 count');
 const scripts=[...html.matchAll(/<script\b[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map(m=>JSON.parse(m[1]));assert.ok(scripts.length>0,path+' missing JSON-LD');
 const nodes=scripts.flatMap(s=>s['@graph']??[s]);assert.ok(nodes.some(n=>n['@type']==='Organization'));assert.ok(nodes.some(n=>n['@type']==='WebSite'));
 if(path.includes('/guides/')||['/corporate/office','/corporate/remote'].includes(path)){assert.ok(nodes.some(n=>n['@type']==='Article'));assert.ok(nodes.some(n=>n['@type']==='BreadcrumbList'));const faq=nodes.find(n=>n['@type']==='FAQPage');assert.ok(faq);for(const q of faq.mainEntity)assert.ok(html.includes(q.acceptedAnswer.text.replaceAll('&','&amp;')),path+' FAQ answer missing from SSR');}
 console.log('PASS public SEO',path);
}
for(const path of ['/login','/register','/account','/admin','/org/test','/join/test','/documents/test','/payments/sandbox','/corporate/new']){
 const r=await fetch(base+path,{redirect:'manual'});assert.match(r.headers.get('x-robots-tag')??'',/noindex/,path+' missing private header');const html=await r.text();assert.match(html,/<meta name="robots" content="[^"]*noindex/,path+' missing private meta');
}
const xml=await(await fetch(base+'/sitemap.xml')).text();const urls=[...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);assert.equal(urls.length,routes.length);assert.equal(new Set(urls).size,urls.length);for(const path of routes)assert.ok(urls.includes(origin+path));
const robots=await(await fetch(base+'/robots.txt')).text();assert.ok(robots.includes('Sitemap: '+origin+'/sitemap.xml'));assert.ok(!robots.includes('Disallow: /_next'));
for(const path of ['/guides/not-a-real-article','/legal/not-a-real-document'])assert.equal((await fetch(base+path)).status,404,path);
const home=await(await fetch(base+'/')).text();assert.ok(home.includes('Нет. ДоброСанта не является маркетплейсом'),'FAQ must be in SSR');
const api=await fetch(base+'/api/public/stats');assert.equal(api.status,200);assert.match(api.headers.get('x-robots-tag')??'',/noindex/);
console.log('PASS private/API noindex, canonical sitemap, robots, true 404s and SSR FAQ');
