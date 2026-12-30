/* Review by voice (v0.9.125): the pure parts. What is said for a card, whether what was heard is the
   answer, which rating or command a short phrase is, where an answer ends (the code word), and where
   speech starts and stops in the microphone's sound. The screen and the loop are src/voice-review.js.

   Premises (the owner's choices of 2026-12-04 and 2026-12-05):
   1. The rating is the owner's. The check only says right, close, not it, or that nothing was heard.
   2. Each step expects something specific: the answer step knows the deletion it asked for; the rating
      step knows its few words. A phrase that matches nothing expected is not guessed at.
   3. The owner's cards are clozes with atomic deletions, so checking is word by word, by spelling and by
      sound, with no language model.
   4. An answer ends with the code word, never with a pause: the owner may stop to think.

   Since v0.9.140 (the owner's choice of 2026-12-07, "I decide if I know it or not") the loop no longer checks
   the answer: it listens only for the code word (voiceCodeHeard) or a tap, reads the answer, and takes the
   rating. voiceMatch, voiceEnd and VOICE_VERDICTS stay here, tested, for when checking comes back. */
import { ankiParseCloze, ankiBuildQueue, ankiTiming, ankiDeckParents } from './anki.js';

const VOICE_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
// Note HTML to text to say: line breaks kept (a list begins on a line of its own), tags dropped, entities decoded.
export function voicePlain(html) {
  return String(html || '').replace(/<br\s*\/?>|<\/(?:p|div|li|h\d)>|<[uo]l\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[\da-f]+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : VOICE_ENTITIES[e.toLowerCase()] ?? m)
    .replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n').trim();
}

// What is said for cloze card n of a note: the front with the deletion as "blank" (its hint after it); a
// deletion alone on its line (a Basic note made a cloze: "question<br>{{c1::answer}}") is not said at all,
// so only the question is. The answers (every place deletion n appears), the sentence with everything
// filled in, and the extra. look (v0.9.150): the question is only a picture ("{{c1::donkey}}" and its photo), so
// there are no words to say: the owner is told to look.
export function voiceCard(text, n, extra = '') {
  const parts = ankiParseCloze(text), answers = [], hints = [];
  const back = ps => ps.map(p => typeof p === 'string' ? p : back(p.parts)).join('');
  const front = ps => ps.map(p => {
    if (typeof p === 'string') return p;
    if (p.n === n) { answers.push(voicePlain(back(p.parts))); hints.push(voicePlain(p.hint || '')); return '\u0001' + (hints.length - 1) + '\u0002'; }
    return front(p.parts);
  }).join('');
  const shown = front(parts), plain = voicePlain(shown), lines = plain.split('\n').map(line => {
    if (/^\u0001\d+\u0002[.?!:]?$/.test(line.trim())) return '';
    return line.replace(/\u0001(\d+)\u0002/g, (m, i) => hints[+i] ? `blank (hint: ${hints[+i]})` : 'blank');
  }).filter(Boolean);
  const look = /<img\b/i.test(shown) && !/[\p{L}\p{N}]/u.test(plain.replace(/\u0001\d+\u0002/g, '')) && !hints.some(Boolean);
  return { look, front: lines.join('\n') || 'blank', answers: answers.filter(Boolean), sentence: voicePlain(back(parts)), extra: voicePlain(extra) };
}

// The same for any note (v0.9.164): an image card's question is its picture (look), and it has no words of its own but
// its extra. Every step of a review asks this, so an image card is answered and rated like the others.
export function voiceNote(note, n) {
  if (!note || note.kind === 'occlusion' || note.masks?.length) return { look: true, front: '', answers: [], sentence: '', extra: voicePlain(note?.extra) };
  return voiceCard(note.text || '', n, note.extra || '');
}

// What is read after the answer, as the owner set it: the sentence filled in, the answer alone, or the
// sentence then the extra.
export function voiceBack(c, mode = 'sentence') {
  // A picture is the whole answer: only the extra has words, read when the owner asked for it.
  if (!c.sentence) return mode === 'extra' ? c.extra : '';
  const answer = (c.answers.join(' and ') || c.sentence).replace(/[\s.]*$/, '.');
  return mode === 'answer' ? answer : mode === 'extra' && c.extra ? c.sentence.replace(/[\s.]*$/, '.') + '\n' + c.extra : c.sentence;
}

// What review by voice says whatever the card (v0.9.133): kept on the device for good, so they never wait.
// The instructions of the very first session name the code word.
export const VOICE_VERDICTS = { right: 'Right.', close: 'Close.', wrong: 'Not quite.', unclear: 'I did not catch an answer.', pass: '' };
// missed (v0.9.155): a rating was said and not understood, said at once so the owner knows it still listens.
// micLost: the microphone did not come back and only a tap answers now.
export function voicePhrases(code = 'done') {
  return { intro: `Review by voice. After each question, say “${code}”, or tap the screen, and I will read the answer. Then rate it: again, hard, good, or easy. Say “read again” to hear it once more.`,
    image: 'Image card. Look at the screen.', done: 'Done for now.', rateAgain: 'Again, hard, good, or easy?', noExtra: 'This card has no extra.',
    missed: 'Didn’t catch that.', micLost: 'The microphone stopped. Tap the screen to answer.',
    // Something close to a word waited for (v0.9.156): asked back, answered yes or no.
    ask: { again: 'Again?', hard: 'Hard?', good: 'Good?', easy: 'Easy?', 'read again': 'Read it again?', [code]: `${code[0].toUpperCase()}${code.slice(1)}?` } };
}

// The phrases any session may say, kept for good on every device.
export const voiceFixed = code => { const p = voicePhrases(code); return [p.intro, p.image, p.done, p.rateAgain, p.noExtra, p.missed, p.micLost, ...Object.values(p.ask)]; };

// What review by voice will say, to make ahead (v0.9.133): for each card due today, tomorrow and the day after
// (v0.9.151), its question and what is read after its answer. Every top-level deck is planned with its own
// limits, as its review would be: today's cards in the order they will come, then each next day's as if the
// days before it had been done, so that the next day's new cards are planned too (before v0.9.151 tomorrow
// counted today's new cards again and planned none of its own). A card is planned once, on its first day;
// cards answered meanwhile move, and the plan is made again. Image cards have nothing of their own to say.
// The next days are planned for six hours after they begin.
// notes: Map of note id to {text, extra, kind, masks}. Returns {today, tomorrow, after, cards: [{id, day, texts}]}.
export function voicePlan({ cards, decks, presets, notes, meta = {}, nowMs, readBack = 'sentence', learnAhead = 1200, random = Math.random }) {
  const at = ms => ankiTiming(meta.crt || 0, meta.creationOffset || 0, ms, meta.rollover ?? 4);
  const today = at(nowMs), next = t => at((t.nextDayAt + 6 * 3600) * 1000), tomorrow = next(today);
  const tops = decks.filter(d => !ankiDeckParents(d.name).length), seen = new Set(), out = [], count = { today: 0, tomorrow: 0, after: 0 };
  for (const [day, timing] of [['today', today], ['tomorrow', tomorrow], ['after', next(tomorrow)]]) {
    const left = day === 'today' ? cards : cards.filter(c => !seen.has(c.id));
    for (const deck of tops) {
      const q = ankiBuildQueue({ cards: left, decks, presets, rootId: deck.id, timing, learnAhead, random });
      const due = q.learning.filter(c => c.due <= timing.nowSecs + (day === 'today' ? learnAhead : 86400));
      for (const card of [...q.main, ...due]) {
        if (seen.has(card.id)) continue; seen.add(card.id); count[day]++;
        const note = notes.get(card.noteId);
        const c = voiceNote(note, card.ord);
        out.push({ id: card.id, day, texts: [c.look ? '' : c.front, voiceBack(c, readBack)].filter(t => t && t.trim()) });
      }
    }
  }
  return { ...count, cards: out };
}

// Words as compared: lower case, no accents or punctuation, "&" and "%" as words, number words as digits
// ("twenty one" is 21), "3.5" kept whole.
const VOICE_NUMBERS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
export function voiceWords(text) {
  const words = String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/%/g, ' percent ').replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'.\s-]/g, ' ').replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/-/g, ' ')
    .split(/\s+/).map(w => w.replace(/^'+|'+$/g, '')).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!(w in VOICE_NUMBERS)) { out.push(w); continue; }
    let v = VOICE_NUMBERS[w]; const next = VOICE_NUMBERS[words[i + 1]];
    if (v >= 20 && v % 10 === 0 && next > 0 && next < 10) { v += next; i++; }
    out.push(String(v));
  }
  return out;
}
const VOICE_FILLER = new Set(['a', 'an', 'the', 'of', 'to', 'is', 'are', 'was', 'it', 'its', "it's", 'that', "that's", 'this', 'and', 'or', 'in', 'on', 'i', 'um', 'uh', 'er', 'erm', 'hmm', 'so', 'well', 'like', 'think', 'say', "i'd", 'answer', 'my']);
function voiceEdits(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
// A rough key for how a word sounds: its consonants in order, after the usual English spellings fold
// together and voiced consonants fold into their unvoiced pairs (Whisper hears "d" for "t", "g" for "k").
export function voiceSound(w) {
  return String(w).replace(/ph/g, 'f').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/[cq]/g, 'k').replace(/x/g, 'ks').replace(/z/g, 's')
    .replace(/dg/g, 'j').replace(/gh/g, '').replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/th/g, 't').replace(/(?!^)[aeiouyhw]/g, '')
    .replace(/b/g, 'p').replace(/d/g, 't').replace(/g/g, 'k').replace(/v/g, 'f').replace(/(.)\1+/g, '$1');
}
// How alike two words are, 0 to 1: by spelling (a letter or two apart) or by sound (the consonants nearly the
// same, in order: "my decaundria" for "mitochondria"). Short words must sound exactly alike, and then count
// for less, so "Paris" is not taken for "praise"; words of one or two consonants only by spelling ("good" and
// "quit" are both k-t). Numbers only equal.
export function voiceAlike(a, b) {
  if (a === b) return 1;
  if (/^\d/.test(a) || /^\d/.test(b)) return 0;
  const spelled = 1 - voiceEdits(a, b) / Math.max(a.length, b.length);
  const sa = voiceSound(a), sb = voiceSound(b);
  const sounded = sa.length >= 4 && sb.length >= 4 ? 0.95 * (1 - voiceEdits(sa, sb) / Math.max(sa.length, sb.length)) : sa.length >= 3 && sa === sb ? 0.8 : 0;
  return Math.max(spelled, sounded);
}
// Is what was heard the answer? Each word of the expected answer (all its parts) is looked for in what was
// heard, also across two or three heard words run together ("mito chondria", "a t p"); extra words do not
// count against. Right at 85% alike on average, close at 50% (half of a two-part answer), otherwise not it;
// nothing heard is "unclear".
export function voiceMatch(heard, answers) {
  const h = voiceWords(heard);
  if (!h.length) return { verdict: 'unclear', score: 0 };
  const all = [].concat(answers || []).flatMap(voiceWords), content = all.filter(w => !VOICE_FILLER.has(w)), want = content.length ? content : all;
  if (!want.length) return { verdict: 'unclear', score: 0 };
  const pool = new Set(h);
  for (let i = 0; i < h.length; i++) { if (h[i + 1]) pool.add(h[i] + h[i + 1]); if (h[i + 2]) pool.add(h[i] + h[i + 1] + h[i + 2]); }
  const best = want.map(w => { let b = 0; for (const x of pool) { b = Math.max(b, voiceAlike(w, x)); if (b === 1) break; } return b; });
  const score = best.reduce((a, b) => a + b, 0) / best.length;
  return { verdict: score >= 0.85 ? 'right' : score >= 0.5 ? 'close' : 'wrong', score: Math.round(score * 100) / 100 };
}

// Short phrases and what they mean. Ratings 1-4 (Anki's Again, Hard, Good, Easy), then commands. "Again"
// alone is a rating; to hear something again, "read again" (voiceReadAgain, looked for first) or "repeat".
const VOICE_PHRASES = [
  ['rate', 1, ['again', 'one', '1', 'a gain', 'again please', 'fail', 'forgot', 'i forgot']],
  ['rate', 2, ['hard', 'two', '2', 'heart', 'hart', 'harder', 'difficult']],
  ['rate', 3, ['good', 'three', '3', 'goods', 'could', 'good one', 'got it']],
  ['rate', 4, ['easy', 'four', '4', 'for', 'easily', 'eazy', 'ez', 'too easy', 'very easy']],
  ['repeat', 0, ['repeat', 'repeat that', 'say it again', 'say that again', 'what', 'pardon', 'sorry', 'come again']],
  ['more', 0, ['more', 'extra', 'tell me more', 'the extra']],
  ['previous', 0, ['previous', 'undo', 'go back', 'back', 'previous card']],
  ['stop', 0, ['stop', 'end', 'quit', 'finish', 'pause', 'stop review', 'that is all', "that's all"]],
  ['pass', 0, ['pass', 'skip', "i don't know", 'i do not know', "don't know", 'no idea', 'dunno', 'not sure', 'show me', 'show answer']],
];
const VOICE_LEAD = new Set(['um', 'uh', 'er', 'erm', 'hmm', 'so', 'okay', 'ok', 'well', 'its', "it's", 'that', "that's", 'i', 'say', "i'd", 'its', 'like', 'oh', 'please']);
// Which rating or command a piece of speech is, among those `allowed` (kinds: 'rate', 'repeat', 'more',
// 'previous', 'stop', 'pass'), or null. Only short pieces count: a sentence is an answer, not a command.
// A word said twice or more, "Good, good." (v0.9.158), is that word: Whisper writes both, and the rule wanted it once.
export function voiceOnce(words) {
  for (let n = 1; n <= words.length / 2; n++) if (words.length % n === 0 && words.every((x, i) => x === words[i % n])) return words.slice(0, n);
  return words;
}
// The one rule for a rating (v0.9.160), for every step and however the words come: what counts is which rating was
// named, not the sentence around it. Before, a phrase had to be on a list, so each new way of saying it was refused
// ("Again, so again", "yeah, good", "that was hard").
//   One rating named, and only small talk around it: that rating (sure).
//   One named among other words, or two different ones: asked back, the last one named ("Good?").
//   None named, or only denied ("not good"): nothing.
// Small talk is listed, ratings are four words: a word missing from the list costs a question, never a wrong rating
// and never silence. Only the rating's own word counts here: "could", "for", "two" mean one only when said alone.
const VOICE_NAMES = { again: 'again', hard: 'hard', harder: 'hard', difficult: 'hard', good: 'good', easy: 'easy', easily: 'easy' };
const VOICE_SMALL = new Set(`a an the it its it's this that that's these i i'm i'd i'll me my we let let's lets us you is are was were be been am will would
  um uh umm uhm er erm hmm hm mm mhm ah oh eh ha huh so okay ok well like yeah yes yep yup no nope nah right alright and or but then now just still once 1 one more time
  too very really pretty quite fairly super kind kinda sort sorta of bit little somewhat rather actually definitely probably maybe basically honestly simply
  say said saying rate rated rating mark marked call give put choose pick go going gonna goes want need think thought guess mean meant feel felt had have got get to for as at on with
  please thanks thank sorry wait man god gosh card number`.split(/\s+/));
const VOICE_NOT = new Set(['not', 'never', "wasn't", "isn't", "don't", "didn't", "won't", "wouldn't", 'without']);
const voiceSmall = (w, i, all) => VOICE_SMALL.has(w) && !(w === 'no' && VOICE_NAMES[all[i + 1]] === 'good'); // "no good" is not good
export function voiceNamed(heard) {
  const w = voiceWords(String(heard || '').replace(/\ba gain\b/gi, 'again'));
  if (!w.length || w.length > 14) return null;
  const names = []; let other = 0;
  for (let i = 0; i < w.length; i++) {
    // Denied, up to two small words on ("not very good", "wasn't that hard"): not named, and nothing else either.
    if (VOICE_NOT.has(w[i])) { let j = i + 1; while (j < w.length && j <= i + 2 && !VOICE_NAMES[w[j]] && voiceSmall(w[j], j, w)) j++; if (VOICE_NAMES[w[j]]) i = j; else other++; continue; }
    if (Object.hasOwn(VOICE_NAMES, w[i])) names.push(VOICE_NAMES[w[i]]); else if (!voiceSmall(w[i], i, w)) other++;
  }
  if (!names.length) return null;
  return { word: names.at(-1), sure: !other && new Set(names).size === 1 };
}
const VOICE_RATES = { again: 1, hard: 2, good: 3, easy: 4 };
export function voiceCommand(heard, allowed = ['rate', 'repeat', 'more', 'previous', 'stop']) {
  if (allowed.includes('repeat') && voiceWords(heard).length <= 8 && voiceReadAgain(heard)) return { kind: 'repeat', value: 0 };
  const whole = voiceWords(heard).join(' ');
  for (const [kind, value, phrases] of VOICE_PHRASES) if (allowed.includes(kind) && phrases.some(p => voiceWords(p).join(' ') === whole)) return { kind, value };
  let w = voiceWords(heard);
  while (w.length > 1 && VOICE_LEAD.has(w[0])) w = w.slice(1);
  while (w.length > 1 && ['please', 'thanks', 'thank'].includes(w[w.length - 1])) w = w.slice(0, -1);
  w = voiceOnce(w);
  const named = allowed.includes('rate') ? voiceNamed(heard) : null;
  if (named?.sure) return { kind: 'rate', value: VOICE_RATES[named.word] };
  if (!w.length || w.length > 4) return null;
  const said = w.join(' ');
  for (const [kind, value, phrases] of VOICE_PHRASES) if (allowed.includes(kind) && phrases.some(p => voiceWords(p).join(' ') === said)) return { kind, value };
  if (w.length === 1 && w[0].length >= 3) {
    let best = null;
    for (const [kind, value, phrases] of VOICE_PHRASES) {
      if (!allowed.includes(kind)) continue;
      for (const p of phrases) { if (/\s|\d/.test(p) || p.length < 4) continue; const s = voiceAlike(w[0], p); if (s >= 0.8 && (!best || s > best.s)) best = { kind, value, s }; }
    }
    if (best) return { kind: best.kind, value: best.value };
  }
  return null;
}

// Was the OS asked to read it again (v0.9.150)? "Read again", "read it again", "read the question again",
// "say that again", "repeat that", as the last words said (Whisper may add "Thank you." after a short phrase), so
// thinking aloud before it does not hide it. "Read" is also heard "red" or "reed". "Again" alone never counts:
// it is a rating.
const VOICE_READ = new Set(['read', 'red', 'reed', 'reads', 'reading', 'reread', 'repeat', 'say', 'said', 'play', 'hear']);
const VOICE_AFTER = new Set(['please', 'thanks', 'thank', 'you', 'bye']);
export function voiceReadAgain(said) {
  const w = voiceWords(String(said || '').replace(/\bre-read\b/gi, 'reread').replace(/\ba gain\b/gi, 'again'));
  while (w.length && VOICE_AFTER.has(w[w.length - 1])) w.pop();
  if (!w.length) return false;
  // "I said again", "I'd say again" is the rating, said once more: not a request to say it again (v0.9.160).
  const told = i => /^(say|said)$/.test(w[i]) && /^(i|i'd|i'll|would|let's|lets)$/.test(w[i - 1] || '');
  const last = w[w.length - 1], before = w.slice(-4, -1).filter((x, i) => !told(Math.max(0, w.length - 4) + i));
  if (last === 'repeat' || last === 'reread') return w.length === 1 || before.at(-1) === 'please';
  if (/^(that|it|this|question|answer)$/.test(last) && ['repeat', 'reread'].some(x => before.includes(x))) return true;
  return last === 'again' && before.some(x => VOICE_READ.has(x));
}

// Does what has been said end with the code word? Then the answer is what came before it. The code word
// may be heard a little off ("final answers", "finale answer"); punctuation does not matter.
export function voiceEnd(said, code = 'final answer') {
  const words = String(said || '').trim().split(/\s+/).filter(Boolean), c = voiceWords(code);
  if (!c.length) return null;
  const norm = words.map(x => voiceWords(x).join(' ')).filter(Boolean);
  if (norm.length < c.length) return null;
  const tail = norm.slice(-c.length);
  if (!tail.every((x, i) => voiceAlike(x, c[i]) >= 0.75)) return null;
  // Drop the code word's words from the original text, keeping what came before as it was heard.
  let drop = c.length, cut = words.length;
  while (drop > 0 && cut > 0) { cut--; if (voiceWords(words[cut]).length) drop--; }
  return { answer: words.slice(0, cut).join(' ').replace(/[\s,;:.]+$/, '') };
}

// Was the code word said (v0.9.140)? `said` is what Whisper wrote of the last few seconds before a pause. Since
// v0.9.155 the code word is the last thing said (the owner's choice of 2026-12-20: "done", one short word, which
// thinking aloud also says: "it's done in the mitochondria" goes on), with what Whisper adds after a short phrase
// ("Thank you.", "Thanks for watching!") and a sound after it ("done, um") dropped. A long code word may be heard a
// little off ("final answers", "finale answer"); a short one (four letters or fewer) only as itself or as Whisper
// writes it ("Dun."), since one letter off would be another word ("gone", "none", "tone").
const VOICE_CODE_AFTER = new Set(['thank', 'thanks', 'you', 'bye', 'please', 'um', 'uh', 'er', 'erm', 'hmm', 'okay', 'ok']);
const VOICE_CODE_SOUNDS = { done: ['dun', 'dunn', 'dunne', 'donne', 'don'] };
export function voiceCodeHeard(said, code = 'done') {
  const c = voiceWords(code), w = voiceWords(said);
  if (!c.length) return false;
  const same = (h, x) => x.length <= 4 ? h === x || (VOICE_CODE_SOUNDS[x] || []).includes(h) : voiceAlike(h, x) >= 0.75;
  for (;;) {
    // "Not done", "I'm not quite done" is the opposite (v0.9.160).
    if (w.length >= c.length && c.every((x, j) => same(w[w.length - c.length + j], x))) return !w.slice(0, w.length - c.length).slice(-2).some(x => VOICE_NOT.has(x));
    if (w.length >= 2 && w[w.length - 2] === 'for' && w[w.length - 1] === 'watching') { w.length -= 2; continue; }
    if (!w.length || !VOICE_CODE_AFTER.has(w[w.length - 1])) return false;
    w.pop();
  }
}

// Kept speech sent between the owner's devices (v0.9.134): IMA ADPCM, 4 bits a sample, a quarter of 16-bit
// sound (about 12 kB a second at 24 kHz), close enough for a voice. A clip is "PSV1", the rate and the number
// of samples (32-bit, little-endian), then the nibbles, low first. One block: the decoder starts where the
// encoder started (0, step 0), and the encoder follows the decoder, so errors do not add up.
const IMA_STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const IMA_INDEX = [-1, -1, -1, -1, 2, 4, 6, 8];
function imaStep(state, code) {
  const step = IMA_STEPS[state.index]; let diff = step >> 3;
  if (code & 4) diff += step; if (code & 2) diff += step >> 1; if (code & 1) diff += step >> 2;
  state.pred = Math.max(-32768, Math.min(32767, state.pred + (code & 8 ? -diff : diff)));
  state.index = Math.max(0, Math.min(88, state.index + IMA_INDEX[code & 7]));
  return state.pred;
}
export function voiceClipPack(pcm, rate) {
  const n = pcm.length, out = new Uint8Array(12 + Math.ceil(n / 2)), view = new DataView(out.buffer);
  out.set([80, 83, 86, 49], 0); view.setUint32(4, rate, true); view.setUint32(8, n, true);
  const st = { pred: 0, index: 0 };
  for (let i = 0; i < n; i++) {
    const step = IMA_STEPS[st.index]; let diff = pcm[i] - st.pred, code = 0;
    if (diff < 0) { code = 8; diff = -diff; }
    if (diff >= step) { code |= 4; diff -= step; } if (diff >= step >> 1) { code |= 2; diff -= step >> 1; } if (diff >= step >> 2) code |= 1;
    imaStep(st, code);
    out[12 + (i >> 1)] |= i & 1 ? code << 4 : code;
  }
  return out;
}
// Returns {rate, pcm: Int16Array}, or null when the bytes are not a whole clip.
export function voiceClipUnpack(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 12 || b[0] !== 80 || b[1] !== 83 || b[2] !== 86 || b[3] !== 49) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), rate = view.getUint32(4, true), n = view.getUint32(8, true);
  if (!rate || b.length < 12 + Math.ceil(n / 2)) return null;
  const pcm = new Int16Array(n), st = { pred: 0, index: 0 };
  for (let i = 0; i < n; i++) { const byte = b[12 + (i >> 1)]; pcm[i] = imaStep(st, i & 1 ? byte >> 4 : byte & 15); }
  return { rate, pcm };
}

// What a clip says of itself, without unpacking it: {rate, samples}, or null when it is not a whole clip.
export function voiceClipInfo(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 12 || b[0] !== 80 || b[1] !== 83 || b[2] !== 86 || b[3] !== 49) return null;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength), rate = view.getUint32(4, true), samples = view.getUint32(8, true);
  return !rate || b.length < 12 + Math.ceil(samples / 2) ? null : { rate, samples };
}

// Where the voice is in a piece of speech (v0.9.150): Kokoro leaves about 0.65 s of silence around every piece, so
// pieces played end to end paused that long between sentences. {start, end} in samples: from a moment before the
// first 10 ms louder than the silence to a moment after the last (a final "s" or "f" is faint: 1.5% of the loudest
// is enough). A piece with no sound is kept whole.
export function voiceBounds(samples, rate, { leadMs = 20, tailMs = 70 } = {}) {
  const n = samples.length, win = Math.max(1, Math.round(rate / 100)), loud = [];
  let peak = 0;
  for (let at = 0; at < n; at += win) { let sum = 0; const end = Math.min(n, at + win); for (let i = at; i < end; i++) sum += samples[i] * samples[i]; const r = Math.sqrt(sum / (end - at)); loud.push(r); if (r > peak) peak = r; }
  const least = Math.max(0.0025, peak * 0.015), first = loud.findIndex(r => r > least);
  if (first < 0) return { start: 0, end: n };
  let last = loud.length - 1; while (loud[last] <= least) last--;
  return { start: Math.max(0, first * win - Math.round(rate * leadMs / 1000)), end: Math.min(n, (last + 1) * win + Math.round(rate * tailMs / 1000)) };
}

// Where speech starts and stops in the microphone's sound. push(samples, rate) returns the pieces that
// ended (each a Float32Array at that rate): speech starts after `startMs` above the noise floor (times
// `ratio`, at least `minRms`) and ends after `silenceMs` below it; `preMs` before the start is kept, and a
// piece longer than `maxMs` is cut. The noise floor follows the room while nobody speaks.
// An early look (v0.9.155): `onEarly(piece)` is called once a speaker has been quiet for 200 ms, with the piece as it
// would end if they stay quiet (a piece keeps 200 ms of its pause), so a word can be written before the pause is
// over; if they stay quiet, the piece that ends is the same sound, sample for sample.
// Over the reading (v0.9.156, `over` true): what the microphone hears of the reading itself (nothing with earphones, what
// the echo canceller leaves on a loudspeaker) is the level to rise above: 1.8 times the loudest tenth of the last 2.5 s
// (but the last 200 ms, which may be the word itself), known after half a second. A piece longer than 2.5 s is not one word and is dropped.
export function voiceSegmenter({ minRms = 0.006, ratio = 2.6, startMs = 80, silenceMs = 800, preMs = 300, maxMs = 25000, onEarly = null } = {}) {
  let over = false, past = [], heard = [], startThr = 0;
  let silence = silenceMs, floor = null, speaking = false, loud = 0, quiet = 0, looked = false, pre = [], cur = [], curMs = 0, carry = new Float32Array(0);
  const KEEP = 200;
  const join = chunks => { const n = chunks.reduce((a, c) => a + c.length, 0), out = new Float32Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out; };
  const self = {
    get speaking() { return speaking; }, get floor() { return floor; },
    // How long a pause ends a piece; changed between steps (a rating is one word, so it can be short).
    get silenceMs() { return silence; }, set silenceMs(ms) { silence = ms; },
    onEarly,
    get over() { return over; }, set over(on) { if (on && !over) past = []; over = !!on; },
    reset() { speaking = false; loud = 0; quiet = 0; looked = false; pre = []; cur = []; curMs = 0; carry = new Float32Array(0); },
    push(samples, rate) {
      const win = Math.max(1, Math.round(rate * 0.02)), out = [];
      let data = carry.length ? join([carry, samples]) : samples, at = 0;
      for (; at + win <= data.length; at += win) {
        const w = data.slice(at, at + win); let sum = 0; for (let i = 0; i < w.length; i++) sum += w[i] * w[i];
        const rms = Math.sqrt(sum / w.length); let thr = Math.max(minRms, (floor ?? rms) * ratio);
        if (over) {
          if (!speaking) { past.push(rms); if (past.length > 125) past.shift(); }
          const old = speaking ? null : past.slice(0, -10);
          thr = speaking ? startThr : old.length < 15 ? Infinity : Math.max(minRms, old.sort((a, b) => a - b)[Math.floor(old.length * 0.9)] * 1.8);
        }
        if (!speaking) {
          if (!over) floor = floor == null ? rms : rms < floor ? floor * 0.8 + rms * 0.2 : floor * 0.995 + rms * 0.005;
          pre.push(w); if (pre.length * 20 > preMs + startMs) pre.shift();
          if (rms > thr) { loud += 20; if (loud >= startMs) { speaking = true; startThr = thr; heard = []; self.startedOver = over; cur = pre; pre = []; curMs = cur.length * 20; quiet = 0; } } else loud = 0;
        } else {
          cur.push(w); curMs += 20; if (self.startedOver) heard.push(rms);
          if (rms < thr * 0.6) quiet += 20; else { quiet = 0; looked = false; }
          if (quiet >= silence || curMs >= (self.startedOver ? 2500 + preMs : maxMs)) {
            const keep = Math.max(1, cur.length - Math.floor(Math.max(0, quiet - KEEP) / 20));
            if (!self.startedOver || quiet >= silence) out.push(join(cur.slice(0, keep))); else past = heard; // the reading itself: its level now
            speaking = false; loud = 0; quiet = 0; looked = false; cur = []; curMs = 0;
          } else if (quiet >= KEEP && !looked && self.onEarly) { looked = true; self.onEarly(join(cur)); }
        }
      }
      carry = data.slice(at);
      return out;
    },
  };
  return self;
}
// Sound at another rate (Whisper wants 16 kHz): linear, averaging when it goes down.
export function voiceResample(a, from, to = 16000) {
  if (from === to) return a;
  const n = Math.floor(a.length * to / from), out = new Float32Array(n), step = from / to;
  for (let i = 0; i < n; i++) {
    const x = i * step, j = Math.floor(x);
    if (step > 1) { const end = Math.min(a.length, Math.floor(x + step)); let s = 0, c = 0; for (let k = j; k < end; k++) { s += a[k]; c++; } out[i] = c ? s / c : 0; }
    else { const f = x - j; out[i] = a[j] * (1 - f) + (a[j + 1] ?? a[j]) * f; }
  }
  return out;
}

// ---- Listening for a few words (v0.9.156) ----
// Whisper asked "what was said?" writes anything: "Dungs" for "done", "Pardon." for "hard", "(air whooshing)" for a
// breath. Each step waits for a handful of words, so it is asked instead "which of these, and how surely?": the words
// are scored as Whisper would write them, and the best is held against what it would write freely.

// Is there a voice in it? A voiced sound repeats itself 70 to 400 times a second; a breath, a rustle or a click does
// not, and every word waited for has a voiced vowel. Three steady frames (10 ms apart) are enough.
export function voiceVoiced(samples, rate, { least = 0.6, frames = 3 } = {}) {
  const step = Math.max(1, Math.floor(rate / 8000)), r = rate / step, n = Math.floor(samples.length / step), a = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < step; k++) s += samples[i * step + k]; a[i] = s / step; }
  const win = Math.round(r * 0.032), hop = Math.round(r * 0.01), lo = Math.floor(r / 400), hi = Math.ceil(r / 70);
  const power = []; let peak = 0;
  for (let at = 0; at + win + hi <= n; at += hop) { let e = 0; for (let i = at; i < at + win; i++) e += a[i] * a[i]; power.push(e); if (e > peak) peak = e; }
  let row = 0;
  for (let f = 0; f < power.length; f++) {
    if (power[f] < peak * 0.02 || !power[f]) { row = 0; continue; }
    const at = f * hop; let best = 0, e2 = 0;
    for (let i = at + lo; i < at + lo + win; i++) e2 += a[i] * a[i];
    for (let lag = lo; lag <= hi; lag++) {
      let s = 0; for (let i = at; i < at + win; i++) s += a[i] * a[i + lag];
      const c = s / Math.sqrt(power[f] * e2 + 1e-12); if (c > best) best = c;
      e2 += a[at + lag + win] ** 2 - a[at + lag] ** 2;
    }
    if (best >= least) { if (++row >= frames) return true; } else row = 0;
  }
  return false;
}

// The words of a step, each with the ways Whisper writes it. While the owner thinks: the code word, "read again".
// For the rating: the four, and the commands. For "Good?": yes or no, or the rating said again.
const VOICE_SETS = { answer: ['read again'], rate: ['again', 'hard', 'good', 'easy', 'read again', 'more', 'previous', 'stop'], confirm: ['yes', 'no', 'again', 'hard', 'good', 'easy', 'stop'] };
export function voiceChoices(stage, codes = ['done']) {
  const ways = w => { const c = w[0].toUpperCase() + w.slice(1); return [` ${c}.`, ` ${c}`, ` ${w}`]; };
  const out = {};
  for (const w of [...(stage === 'answer' || stage === 'code' ? codes : []), ...(stage === 'code' ? ['yes', 'no'] : VOICE_SETS[stage] || [])]) out[w] = w === 'yes' ? [' Yes.', ' Yes', ' Yeah.'] : ways(w);
  return out;
}
// What the scores say. sure: act on it. ask: "Good?". none: not one of them. (Natural logs: `score` is the best word
// written whole, `free` what Whisper would write freely, null when not needed; `silence` its own sign that nobody
// speaks. The limits come from 340 words in 34 voices, quiet and noisy ones too, against 40 breaths and 80 other
// phrases: "done" and "read again" 68 of 68, ratings 198 of 204, no breath taken for a word.)
export const VOICE_SURE = -1.2;
export function voiceVerdict({ word, score, free = null, silence = 0 }) {
  if (!word || !Number.isFinite(score)) return { kind: 'none', word: null };
  if (score > VOICE_SURE) return { kind: 'sure', word };
  if (silence > 0.6 && score < -3 || free == null) return { kind: 'none', word: null };
  const fit = score - free;
  if (fit > -2 && score > -6) return { kind: 'sure', word };
  return silence < 0.6 && fit > -4.5 && score > -10 ? { kind: 'ask', word } : { kind: 'none', word: null };
}
// The same from words alone (a computer's Whisper, which gives no scores): the word itself, or something close to it.
export function voiceNearly(heard, words) {
  const named = voiceReadAgain(heard) ? null : voiceNamed(heard); if (named && !named.sure && words.includes(named.word)) return named.word;
  let w = voiceWords(heard); while (w.length > 1 && VOICE_LEAD.has(w[0])) w.shift(); w = voiceOnce(w);
  if (!w.length || w.length > 3) return null;
  let best = null;
  for (const x of words) { const c = voiceWords(x); if (c.length !== w.length || x.length < 4) continue; const s = Math.min(...c.map((y, i) => voiceAlike(w[i], y))); if (s >= 0.6 && s < 1 && (!best || s > best.s)) best = { word: x, s }; }
  return best?.word || null;
}
// Whisper's notes about sounds, "(air whooshing)" or "[MUSIC]", are not words the owner said.
export const voiceSpoken = text => String(text || '').replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪[^♪]*♪?/g, ' ').replace(/\s+/g, ' ').trim();
