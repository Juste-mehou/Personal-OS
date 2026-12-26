// Runs one of the OS's own voice tests, unmodified, on the Cards page (docs/CARDS.md):
//   node -r ./tests/support/voice-on-cards.cjs tests/voice-review-browser.cjs
// Where the test opens dist/test.html, it gets Cards instead, signed in to a new cards account on the real
// migrations. Added around the page, for the test only: the names the tests use for its parts (stage2Test, the
// "Anki" button and panel), and the OS's wording, which some tests read. The voice, the cards and the review are the page's own.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const API='https://sync.test',DIST=path.resolve(__dirname,'../../dist/cards'),TYPES={'.js':'text/javascript','.wasm':'application/wasm','.png':'image/png'};
globalThis.onCards=true;let people=0;const once=(async()=>{
 const {emptyDatabase,migrate}=await import('./supabase-db.mjs'),{assembleCards}=await import('../../scripts/assemble-cards.mjs');
 const html=assembleCards({env:{CARDS_SUPABASE_URL:API,CARDS_SUPABASE_KEY:'sb_publishable_test'},words:false}).html.replace('const Cards=(()=>{',()=>'Object.defineProperty(window,"stage2Test",{get:()=>({Kernel:PersonalOSKernel,sync:stage2Sync,repository:stage2Repository})});const Cards=(()=>{');
 const db=await emptyDatabase(),{failed}=await migrate(db);if(failed)throw Error(failed);
 const server=http.createServer((q,r)=>{const p=decodeURIComponent(q.url.split('?')[0]),f=path.join(DIST,p);if(p==='/'){r.setHeader('Content-Type','text/html; charset=utf-8');return r.end(html);}
  if(!f.startsWith(DIST)||!fs.existsSync(f)){r.statusCode=404;return r.end();}r.setHeader('Content-Type',TYPES[path.extname(f)]||'application/octet-stream');r.end(fs.readFileSync(f));});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));server.unref();return {db,base:`http://localhost:${server.address().port}/`};})();
async function account(ctx){const {db}=await once,n=String(++people).padStart(12,'0'),id='77777777-0000-4000-8000-'+n,email=n+'@x.test',user={id,email,user_metadata:{cards_own_password:true}};
 await db.query('insert into auth.users(id,email) values($1,$2)',[id,email]);await db.query('insert into pos_private.cards_access(user_id) values($1)',[id]);
 await ctx.route(API+'/**',async route=>{const q=route.request(),p=new URL(q.url()).pathname,json=(status,body)=>route.fulfill({status,json:body});
  if(p==='/auth/v1/token')return json(200,{access_token:'t',refresh_token:'r',expires_in:36e5,user});
  const fn=/\/rpc\/(pos_\w+)$/.exec(p)?.[1];if(!fn)return json(400,{message:'Bucket not found'});
  try{return json(200,await db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);return (await tx.query(`select public.${fn}($1::jsonb) r`,[JSON.stringify(q.postDataJSON().p_request)])).rows[0].r;}));}catch(e){return json(e.code==='42501'?403:400,{message:e.message});}});
 return email;}
/* voice-prep reads the line under the decks as it is signed out: signed in, it speaks of the sharing step instead. */
const signedOut=/voice-prep/.test(process.argv[1]||'');
async function dress(page){await page.locator('.ak-shell').waitFor({timeout:30000});await page.waitForFunction(()=>document.querySelector('.ak-launcher'));
 await page.evaluate(()=>{const panel=document.getElementById('pos-panel-anki');panel.setAttribute('role','tabpanel');panel.setAttribute('aria-label','Anki');
  if(!document.getElementById('pos-workspace-chrome')){const c=document.createElement('span');c.id='pos-workspace-chrome';c.hidden=true;const b=document.createElement('button');b.textContent='Anki';b.onclick=()=>PersonalOSAnki.open('decks');document.getElementById('cards-head').append(c,b);}});
 if(signedOut)await page.evaluate(()=>{stage2Test.sync.transport.session=null;});}
const launch=chromium.launch.bind(chromium);
chromium.launch=async options=>{const browser=await launch(options),make=browser.newContext.bind(browser);
 browser.newContext=async o=>{const ctx=await make(o),email=await account(ctx),open=ctx.newPage.bind(ctx);
  ctx.newPage=async()=>{const page=await open(),go=page.goto.bind(page),again=page.reload.bind(page);let here=false;
   page.goto=async(url,...rest)=>{if(!/\/test\.html(\?|$)/.test(url))return go(url,...rest);here=true;const {base}=await once;await go(base);
    await page.locator('.ak-shell,.cards-signin').first().waitFor({timeout:30000});
    if(await page.locator('.cards-signin').count()){await page.getByLabel('Email').fill(email);await page.getByLabel('Password').fill('x');await page.getByRole('button',{name:'Sign in'}).click();}
    await dress(page);console.log('  (on the Cards page)');};
   page.reload=async(...a)=>{const r=await again(...a);if(here)await dress(page);return r;};
   return page;};
  return ctx;};
 return browser;};
