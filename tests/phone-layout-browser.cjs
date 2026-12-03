// The phone layout (390 px), in the built app with a made-up day: the activity name in a day row has room
// (the time and buttons go below it), Settings does not cover the title, and to-do buttons sit under their text.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const node=(id,label,bucket,...children)=>({id,label,bucket,color:'#3a7d44',archived:false,children});
const tax=[node('work','Work','work',node('immig','Immigration paperwork','work'))];
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try{const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.clock.install({time:new Date('2026-11-12T10:30:00-05:00')});
  await p.goto('file://'+path.resolve(__dirname,'../dist/test.html'));await p.waitForFunction(()=>window.PersonalOSSpirit?.memory&&window.PersonalOSSpirit.todos);
  await p.evaluate(async({tax})=>{const app=stage2Test.app(),repo=stage2Test.repository;app.set('taxonomy',tax);app.set('settings',{...repo.read('settings'),dayStart:'06:00'});
   app.set('log:2026-11-12',[{id:'b',activityId:'immig',startTime:'08:00',durationMin:90,requestedDurationMin:90,locked:false,pending:false,note:'Gather evidence for the petition',cost:null,loggedAt:'x'}]);app.set('log-index',['2026-11-12']);await repo.flush();
   PersonalOSSpirit.memory.todoBaselined=new Date().toISOString();PersonalOSSpirit.todos.create('NIW cover letter immigration paperwork 6h nov20!');},{tax});
  const row=p.locator('#entryrow-b');await row.waitFor();
  const text=await row.evaluate(r=>{const d=r.querySelector('[aria-label="Edit entry"]>div:not(.pos-stub)');const first=d.firstElementChild;return {w:d.getBoundingClientRect().width,full:first.scrollWidth<=first.clientWidth+1,txt:first.textContent};});
  // Since v0.9.112 the times sit in the stub at the row's left, so this line holds the name alone (it used to share ~50 px with the start time).
  assert.ok(text.w>=200&&text.full&&/Immigration paperwork/.test(text.txt)&&!/AM|PM/.test(text.txt),JSON.stringify(text));
  const hit=(a,c)=>a.x<c.x+c.width&&c.x<a.x+a.width&&a.y<c.y+c.height&&c.y<a.y+a.height;
  const brand=await p.locator('.pos-brand').boundingBox(),settings=await p.locator('.pos-utilities').boundingBox();assert.ok(!hit(brand,settings),'Settings does not cover the title');
  await p.evaluate(()=>PersonalOSSpirit.open('todos'));const todo=p.locator('.sp-todo').first();await todo.waitFor();
  const [t,a]=await Promise.all([todo.locator('div').first().boundingBox(),todo.locator('.sp-actions').boundingBox()]);assert.ok(a.y>=t.y+t.height-1,'to-do buttons are under the text');
  assert.deepEqual(errors,[]);console.log('PASS phone: activity names have room in day rows, Settings does not cover the title, to-do buttons sit under their text');
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
