// A calendar event's conflict choices stay on the phone's screen (v0.9.152): when an event from a calendar that asks
// first lands on a time already taken, the pill's card says "Already at that time: …" and offers Same event, Replace it,
// Move it after, Add then and Other time…. On a 390 px phone that block wrapped into a second column off the right edge
// of the pill (the card was a column by then, but still allowed to wrap), so the owner saw a ✓ Add that refused with
// "Choose Replace it, Move it after or Add then." and none of those buttons. Checked in the built app with made-up data
// on the phone (isMobile, hasTouch) and on a 1280 px laptop, where nothing changes: the block and every button sit
// inside the pill's body, under the ✓ Add, and the card has no hole.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,level,...children)=>({id,label,bucket,color:'#378ADD',level,archived:false,children});
const tax=[node('work','Work','work',0,node('deep','Deep work','work',1),node('meet','Meetings','work',1))];
const D='2026-11-18';
const cal=(...evs)=>'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'+evs.join('')+'END:VCALENDAR\r\n';
const ev=(uid,d,s,e,sum)=>`BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTART;TZID=America/New_York:${d}T${s}00\r\nDTEND;TZID=America/New_York:${d}T${e}00\r\nSUMMARY:${sum}\r\nEND:VEVENT\r\n`;
const CHOICES=['Same event','Replace it','Move it after','Add then','Other time…'];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,vp,mobile] of [['phone',{width:390,height:844},true],['laptop',{width:1280,height:900},false]]){
   const ctx=await browser.newContext({viewport:vp,isMobile:mobile,hasTouch:mobile,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',x=>errors.push(x.message));
   const work=cal(ev('review',D.replace(/-/g,''),'1500','1530','Design review'));
   await page.route('https://proj.supabase.co/**',r=>r.request().url().endsWith('/functions/v1/calendar-feed')?r.fulfill({json:{ics:work}}):r.fulfill({status:503,json:{message:'offline in test'}}));
   await page.clock.install({time:new Date('2026-11-18T14:00:00-05:00')});
   await page.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
   await page.evaluate(async([t,D])=>{const repo=stage2Test.repository,app=stage2Test.app();app.set('taxonomy',t);app.set('settings',{...repo.read('settings'),dayStart:'06:30'});
    app.set('log:'+D,[{id:'b',activityId:'deep',startTime:'14:45',durationMin:60,requestedDurationMin:60,locked:false,pending:false,note:null,cost:null,loggedAt:'2026-11-18T12:00:00.000Z'}]);
    app.set('log-index',[D]);await repo.flush();
    const tr=stage2Test.sync.transport;tr.config={url:'https://proj.supabase.co',key:'sb_publishable_test'};tr.session={access_token:'token-1',refresh_token:'r',expires_at:Date.now()/1000+3600,user:{id:'u'}};
    PersonalOSSpirit.saveRule({kind:'calendar',name:'Work',ics:'https://calendar.example.com/w.ics',activityId:'meet',auto:false,text:'Events from "Work"',createdAt:'2026-11-01T12:00:00.000Z'});
    await PersonalOSSpirit.refreshCalendars({force:true});},[tax,D]);
   const pill=page.getByRole('region',{name:'Spirit for this day'}),toggle=pill.locator('.sp-day-toggle');
   await toggle.waitFor();if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
   const card=pill.locator('.sp-day-calendar',{hasText:'Design review'});await card.locator('.sp-day-overlap').waitFor();await page.waitForTimeout(300);
   const m=await page.evaluate(choices=>{const body=document.querySelector('section.sp-day .sp-day-body').getBoundingClientRect(),card=[...document.querySelectorAll('section.sp-day .sp-day-calendar')].find(c=>/Design review/.test(c.textContent));
    const r=card.getBoundingClientRect(),block=card.querySelector('.sp-day-overlap').getBoundingClientRect(),add=[...card.querySelectorAll('button')].find(b=>b.textContent.trim()==='✓ Add').getBoundingClientRect();
    const buttons=choices.map(t=>{const b=[...card.querySelectorAll('button')].find(b=>b.textContent.trim()===t);return b?{t,...b.getBoundingClientRect().toJSON()}:{t,missing:true};});
    return {body:body.toJSON(),card:r.toJSON(),block:block.toJSON(),add:add.toJSON(),buttons,small:card.querySelector('.sp-day-overlap small').textContent};},CHOICES);
   assert.match(m.small,/^Already at that time: Deep work/);
   const inside=(b,what)=>{assert.ok(b.left>=m.body.left-1&&b.right<=m.body.right+1,`${name}: ${what} is off the pill's body (${Math.round(b.left)}–${Math.round(b.right)} against ${Math.round(m.body.left)}–${Math.round(m.body.right)})`);};
   inside(m.block,'the overlap block');for(const b of m.buttons){assert.ok(!b.missing,name+': '+b.t+' missing');inside(b,b.t);assert.ok(b.height<=40,name+': '+b.t+' wrapped to '+Math.round(b.height)+' px');}
   assert.ok(m.block.top>=m.add.bottom-1,name+': the block is under the ✓ Add');
   assert.ok(m.block.top-m.add.bottom<40,name+': a hole of '+Math.round(m.block.top-m.add.bottom)+' px between the ✓ Add and the block');
   assert.ok(m.card.bottom-m.block.bottom<30,name+': a hole of '+Math.round(m.card.bottom-m.block.bottom)+' px under the block');
   assert.deepEqual(errors,[]);await ctx.close();}
  console.log('PASS pill overlap: on the phone a calendar event\'s "Already at that time" and its five choices sit inside the pill under the ✓ Add, buttons on one line, no hole; the laptop unchanged');
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e.message||e);process.exit(1);});
