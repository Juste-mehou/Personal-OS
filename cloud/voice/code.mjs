// The app's own code for what is said, how it is cut, how it is pronounced, and what each piece is called, taken from
// src/speech.js and src/kernel, never copied: a clip's name is a hash of its words, so a copy that drifted would make
// speech no device asks for. Each run reads the newest from the public repository (the same files the site is built
// from); the copy put in the container when it was built is used when that fails.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
export const FILES = ['src/speech.js', 'src/kernel/voice.js', 'src/kernel/anki.js'];
const between = (s, from, to) => { const a = s.indexOf(from), b = s.indexOf(to, a); if (a < 0 || b < 0) throw new Error('src/speech.js changed where cloud/voice reads it: ' + from.trim()); return s.slice(a, b); };

export function fromSpeech(source, phonemize) {
  const s = source.replace(/\r\n?/g, '\n');
  const text = between(s, ' function marks(line){', '\n /* Kokoro. This function runs inside a worker'), key = between(s, ' const cyrb=', ' const toPcm='), pcm = between(s, ' const toPcm=', ' const toFloat=');
  const core = between(s, ' function core(){', '  async function style(name){').replace('phon=null', 'phon=phonemize');
  if (!core.includes('phon=phonemize')) throw new Error('src/speech.js changed where cloud/voice reads it: phon=null');
  const max = /MAX_CHARS=(\d+)/.exec(s)?.[1]; if (!max) throw new Error('src/speech.js changed where cloud/voice reads it: MAX_CHARS');
  return new Function('phonemize', `const MAX_CHARS=${max};\n${text}\n${key}\n${pcm}\n${core}return {phonemes,VOCAB};}\nconst c=core();return {pieces,clipKey,toPcm,phonemes:c.phonemes,VOCAB:c.VOCAB};`)(phonemize);
}
export async function loadCode({ from, local, phonemize, dir = '/tmp/voice-code', log = console.log }) {
  const use = async read => {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir + '/kernel', { recursive: true }); fs.writeFileSync(dir + '/package.json', '{"type":"module"}');
    const got = {}; for (const f of FILES) got[f] = await read(f);
    const speech = fromSpeech(got[FILES[0]], phonemize);
    for (const f of FILES.slice(1)) fs.writeFileSync(path.join(dir, 'kernel', path.basename(f)), got[f]);
    return { speech, kernel: await import(pathToFileURL(dir + '/kernel/voice.js').href + '?' + Math.random()), anki: await import(pathToFileURL(dir + '/kernel/anki.js').href) };
  };
  if (from) try {
    return await use(async f => { const r = await fetch(from + f, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(f + ': ' + r.status); return r.text(); });
  } catch (e) { log('The newest code could not be used (' + e.message + '); the copy in the container is.'); }
  return use(async f => fs.readFileSync(path.join(local, f), 'utf8'));
}
