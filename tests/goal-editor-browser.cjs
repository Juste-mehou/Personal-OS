// A goal's editor opens (v0.9.117), in the built app: a goal card's ✎ used to take the whole app down to
// "Personal OS needs a compatibility check" (ReactDOM is not defined). Checks, on a laptop and a phone:
// a quarterly goal added with + opens its editor over the page; the title is edited and saved, and the
// card shows it; the saved goal is still there after a reload; Escape closes the editor without saving;
// an annual goal's ✎ opens too; no error on the page.
const assert=require('assert/strict'),path=require('path'),{chromium}=require('playwright');
const app='file://'+path.resolve(__dirname,'../dist/test.html');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
 try{
  for(const [name,opts] of [['laptop',{viewport:{width:1280,height:900}}],['phone',{viewport:{width:390,height:844},isMobile:true,hasTouch:true}]]){
   const ctx=await browser.newContext({...opts,timezoneId:'America/New_York'}),page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   const ready=()=>page.waitForFunction(()=>window.PersonalOSSpirit?.memory&&!document.getElementById('pos-workspace-chrome').dataset.opening);
   await page.goto(app);await ready();
   const panel=page.locator('#pos-panel-goals'),crashed=page.getByText('Personal OS needs a compatibility check');
   const editor=page.locator('body>div').filter({has:page.getByRole('button',{name:'Save',exact:true})});
   const tab=async label=>{await panel.getByRole('button',{name:label,exact:true}).click();};
   await page.getByRole('button',{name:'Goals & reflections'}).click();await tab('Quarterly');
   await panel.getByRole('button',{name:'+',exact:true}).first().click();
   await panel.getByText('New goal — edit me').waitFor();
   await panel.getByRole('button',{name:'✎',exact:true}).first().click();
   assert.equal(await crashed.isVisible(),false,name+': the ✎ does not take the app down');
   await editor.waitFor();
   const title=editor.locator('input').first();
   assert.equal(await title.inputValue(),'New goal — edit me',name+': the editor opens on the goal');
   await title.fill('Ship the thing');await editor.getByRole('button',{name:'Save',exact:true}).click();
   await editor.waitFor({state:'detached'});
   await panel.getByText('Ship the thing').waitFor();
   await page.evaluate(()=>stage2Test.repository.flush());
   await page.reload();await ready();
   if(!await panel.isVisible())await page.getByRole('button',{name:'Goals & reflections'}).click();
   await tab('Quarterly');await panel.getByText('Ship the thing').waitFor();
   // Escape closes without saving.
   await panel.getByRole('button',{name:'✎',exact:true}).first().click();await editor.waitFor();
   await editor.locator('input').first().fill('Not this');await page.keyboard.press('Escape');
   await editor.waitFor({state:'detached'});
   assert.equal(await panel.getByText('Ship the thing').isVisible(),true,name+': Escape keeps the saved title');
   assert.equal(await panel.getByText('Not this').count(),0);
   // The same card on the Annual tab.
   await tab('Annual');await panel.getByRole('button',{name:'+ Add',exact:true}).first().click();
   await panel.getByRole('button',{name:'✎',exact:true}).first().click();await editor.waitFor();
   assert.equal(await crashed.isVisible(),false,name+': an annual goal\'s ✎ opens too');
   await editor.getByTitle('Close').click();await editor.waitFor({state:'detached'});
   assert.deepEqual(errors,[]);
   console.log('PASS goal editor '+name+': ✎ opens the editor; edit, save, reload, Escape; annual too');
   await ctx.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error('FAIL',e);process.exit(1);});
