// Assembles Cards (docs/CARDS.md): the OS's own Anki, voice, storage and sync source in a frame of its own, for an
// account that has only cards. Nothing of the schedule, Spirit, the companions or the compiled bundle goes in.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, kernelSource } from './assemble.mjs';

export const CARDS_MODULES = ['storage.js', 'writing.js', 'busy.js', 'speech.js', 'dictation.js', 'voice-review.js', 'graph.js', 'sync-store.js', 'sync.js', 'audio.js', 'anki.js'];
export const CARDS_KERNEL = ['anki.js', 'ankiimport.js', 'ankitext.js', 'voice.js'];
export const CARDS_STYLES = ['anki.css', 'dictation.css', 'voice-review.css'];
const read = p => readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n?/g, '\n');

// Where the source speaks of the OS around it, and one rule that differs: a cards account has a cap on its voice
// clips, and a full folder refuses the next one, so the daily clearing must run then too (it is what makes room).
const WORDS = [[/, reached as Spirit reaches Ollama\./g, ', which keeps it on your own devices.'], [/ \(Tailscale, as for Ollama\)/g, ' (Tailscale)'], [/Nothing read leaves your devices\./g, 'The reading is done on your device.'], [/nothing leaves your devices/g, 'your voice never leaves your devices'], [/Spirit › Settings › /g, 'Settings › '], [/reviewed in the OS\b/g, 'reviewed here'], [/\bthe OS’s tab\b/g, 'this tab'], [/\bthe OS\b/g, 'this page']];
const PATCHES = [
  ["if(!u.stopped&&localStorage.getItem('pos:voice-share:pruned')!==day)", "if((!u.stopped||u.stopped==='refused')&&localStorage.getItem('pos:voice-share:pruned')!==day)"],
  // The line under the decks was redrawn between a press and its release (the press itself starts "using the page"),
  // so the first ▶ Start or ⏸ Pause after a minute away was lost. It waits for the release, a second at most. The OS has the same
  // fault (found 2026-12-26); once fixed in src/voice-review.js, the build stops here and these two go.
  ["addEventListener('pos-busy',e=>{Prep.paint();", "let pressed=null;const release=()=>{if(!pressed)return;clearTimeout(pressed);pressed=null;Prep.paint();};\n addEventListener('pointerdown',e=>{if(e.target.closest?.('.vr-ready')){clearTimeout(pressed);pressed=setTimeout(release,1000);}},{capture:true,passive:true});\n for(const k of ['pointerup','pointercancel'])addEventListener(k,()=>setTimeout(release,30),{capture:true,passive:true});\n addEventListener('pos-busy',e=>{setTimeout(()=>Prep.paint());"],
  ["   l.replaceChildren(...kids);}};", "   if(!pressed)l.replaceChildren(...kids);}};"]];
function moduleSource(name, words) {
  let text = read('src/' + name);
  if (name === 'voice-review.js') for (const [from, to] of PATCHES) {
    if (text.split(from).length !== 2) throw new Error('Cards: src/voice-review.js changed where scripts/assemble-cards.mjs patches it: ' + from);
    text = text.replace(from, () => to);
  }
  if (words) for (const [from, to] of WORDS) text = text.replace(from, to);
  return text;
}

// The server this copy signs in to, from the host's build settings. Both are public by design (every visitor's
// browser has them); a secret key is refused.
export function connection(env = process.env) {
  const url = (env.CARDS_SUPABASE_URL || '').trim(), key = (env.CARDS_SUPABASE_KEY || '').trim();
  if (!url && !key) return null;
  if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(url)) throw new Error('CARDS_SUPABASE_URL must look like https://xxxx.supabase.co');
  if (!key.startsWith('sb_publishable_')) throw new Error('CARDS_SUPABASE_KEY must be the publishable key (sb_publishable_…), never a secret one.');
  return { url: new URL(url).origin, key };
}

// words: false keeps the OS's own wording, for running its voice tests here (tests/support/voice-on-cards.cjs).
export function assembleCards({ env = process.env, words = true } = {}) {
  const version = read('VERSION').trim(), put = (text, token, value) => {
    if (text.split(token).length !== 2) throw new Error(token + ' must appear exactly once.');
    return text.replace(token, () => value);
  };
  const module = read('cards/before.js') + kernelSource(ROOT, CARDS_KERNEL) + CARDS_MODULES.map(name => moduleSource(name, words)).join('\n') + '\n'
    + put(read('cards/app.js'), '@@CONNECTION@@', JSON.stringify(connection(env)));
  if (/<\/script/i.test(module)) throw new Error('Cards: a closing script tag in the source.');
  let html = put(read('cards/shell.html'), '@@VERSION@@', version);
  html = put(html, '@@CSS@@', read('cards/cards.css') + CARDS_STYLES.map(name => read('src/' + name)).join('\n'));
  return { html: put(html, '@@MODULE@@', module), version };
}
