// Kokoro's full model on the processor. Both files come from the kokoro-onnx release on GitHub and are checked against
// the sums below before use; they are fetched only when there is something to say.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { Readable } from 'node:stream'; import { pipeline } from 'node:stream/promises';
const RELEASE = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/';
const SUMS = { 'kokoro-v1.0.onnx': '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5', 'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d' };
async function sum(file) { const h = createHash('sha256'); for await (const c of fs.createReadStream(file)) h.update(c); return h.digest('hex'); }
async function file(name, dir) {
  const at = path.join(dir, name);
  if (!fs.existsSync(at)) { fs.mkdirSync(dir, { recursive: true }); const r = await fetch(RELEASE + name); if (!r.ok) throw new Error(name + ' could not be fetched (' + r.status + ')'); await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(at)); }
  if (await sum(at) !== SUMS[name]) { fs.rmSync(at, { force: true }); throw new Error(name + ' is not the file expected'); }
  return at;
}
// One voice (510 styles of 256 numbers) out of the voices file, a zip of uncompressed .npy arrays.
export function voiceFrom(zip, name) {
  let end = zip.length - 22; while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  for (let at = zip.readUInt32LE(end + 16), n = zip.readUInt16LE(end + 10); n--;) {
    const nameLen = zip.readUInt16LE(at + 28), entry = zip.toString('utf8', at + 46, at + 46 + nameLen);
    if (entry === name + '.npy') {
      const method = zip.readUInt16LE(at + 10), size = zip.readUInt32LE(at + 24), head = zip.readUInt32LE(at + 42); if (method !== 0) throw new Error('the voices file is packed');
      const start = head + 30 + zip.readUInt16LE(head + 26) + zip.readUInt16LE(head + 28), npy = zip.subarray(start, start + size), data = 10 + npy.readUInt16LE(8);
      return new Float32Array(npy.buffer.slice(npy.byteOffset + data, npy.byteOffset + size));
    }
    at += 46 + nameLen + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  throw new Error('no voice called ' + name);
}
export async function kokoro({ dir = process.env.MODEL_DIR || '/tmp/kokoro', phonemes, VOCAB }) {
  const ort = await import('onnxruntime-node'), model = await file('kokoro-v1.0.onnx', dir), zip = fs.readFileSync(await file('voices-v1.0.bin', dir)), styles = new Map();
  const session = await ort.InferenceSession.create(model, { intraOpNumThreads: Number(process.env.THREADS || 1) });
  if (process.env.K_SERVICE || process.env.CLOUD_RUN_JOB) fs.rmSync(model); // files there are kept in memory
  return async (text, voice, speed) => {
    if (!styles.has(voice)) styles.set(voice, voiceFrom(zip, voice)); const style = styles.get(voice);
    const ids = [0]; for (const c of await phonemes(text, voice[0] === 'b')) { const t = VOCAB[c]; if (t !== undefined && ids.length < 511) ids.push(t); } ids.push(0);
    const at = 256 * Math.min(ids.length - 2, 509), [a, b, c] = session.inputNames;
    const out = await session.run({ [a]: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]), [b]: new ort.Tensor('float32', style.slice(at, at + 256), [1, 256]), [c]: new ort.Tensor('float32', [speed], [1]) });
    return { audio: out[session.outputNames[0]].data, rate: 24000 };
  };
}
