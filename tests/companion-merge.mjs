// A companion's plan edited on this device while the cloud copy moved on (a companion wrote a result,
// added a second pass, another device saved): the owner's edits are merged into the newer plan.
import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const ctx={structuredClone,crypto};vm.createContext(ctx);vm.runInContext(fs.readFileSync(new URL('../src/companion-life.js',import.meta.url),'utf8')+';globalThis.life=CompanionLife',ctx);
const life=ctx.life,plain=v=>JSON.parse(JSON.stringify(v));
const t=(id,extra={})=>({id,note:'Do '+id+'.',result:'',date:'2026-11-11',start:'00:0'+id.charCodeAt(0)%10,status:'planned',...extra});
const base={revision:1,activities:[t('a'),t('b'),t('c')],questions:[{id:'q1',status:'open',answer:''}],products:[]};
/* The owner edits b's note, moves c, removes a, adds d; meanwhile the cloud wrote a's result, b's result and added a second pass. */
const local=structuredClone(base);local.activities[1].note='Do b as a table.';local.activities[2].start='00:00';local.activities=local.activities.filter(x=>x.id!=='a');local.activities.push(t('d'));
const latest=structuredClone(base);latest.activities[0].result='AI run 1\nDone a.';latest.activities[1].result='AI run 2\nDone b.';latest.activities.push(t('e',{followUpOfEntry:'b',secondPassOf:'2'}));latest.questions[0].status='validated';latest.products=[{id:'p',title:'Ledger'}];
const m=plain(life.merge3(base,local,latest));
const by=Object.fromEntries(m.activities.map(x=>[x.id,x]));
assert.equal(by.a,undefined,'the owner removed a');
assert.equal(by.b.note,'Do b as a table.','the owner\'s edit kept');assert.equal(by.b.result,'AI run 2\nDone b.','the companion\'s result kept');
assert.equal(by.c.start,'00:00');assert.ok(by.d,'the owner\'s new task kept');assert.ok(by.e,'the companion\'s second pass kept');
assert.equal(m.questions[0].status,'validated');assert.deepEqual(m.products,[{id:'p',title:'Ledger'}]);
/* Both changed the same field: the owner wins. Nothing changed locally: the cloud version as is. */
const l2=structuredClone(base),r2=structuredClone(base);l2.activities[0].note='Mine.';r2.activities[0].note='Theirs.';
assert.equal(plain(life.merge3(base,l2,r2)).activities[0].note,'Mine.');
assert.deepEqual(plain(life.merge3(base,structuredClone(base),latest)),plain(latest));
/* A field the cloud removed stays removed unless the owner changed it. */
const b3={x:1,y:2},l3={x:1,y:2,z:3},r3={x:1};assert.deepEqual(plain(life.merge3(b3,l3,r3)),{x:1,z:3});
console.log('PASS plan merge: the owner\'s edits (note, order, removal, new task) and the companion\'s results and second pass both survive; same field, the owner wins');
