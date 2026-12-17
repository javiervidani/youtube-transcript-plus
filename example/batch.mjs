// Slow, safe batch: node example/batch.mjs <list.txt> <out-dir> [--time] [--min=20] [--max=60]
// list.txt: one YouTube link or id per line ("#" comments allowed). One video at a time, random pause (default 20-60 s) between videos.
// Done videos (<out>/<id>.txt) are skipped, so a rerun continues. "Too many requests" -> wait 10, 30, 60 min, then stop (exit 2).
// --daily=N: stop after N new transcripts today (local date), so a daily cron can work through a long list slowly (no flag = no limit).
// Every video is logged in <out>/_report.jsonl (ok | no-captions | failed).
import fs from 'node:fs';
import path from 'node:path';
import { fetchTranscript, toPlainText } from '../dist/youtube-transcript-plus.mjs';

const [listFile, outDir, ...flags] = process.argv.slice(2);
if (!listFile || !outDir) { console.error('usage: node example/batch.mjs <list.txt> <out-dir> [--time] [--min=20] [--max=60] [--daily=10]'); process.exit(1); }
const num = (name, d) => Number((flags.find((f) => f.startsWith(`--${name}=`)) || '').split('=')[1]) || d;
const [min, max] = [num('min', 20), num('max', 60)];
const retrieveVideoId = (s) => { // 11-char id, bare or inside a watch / shorts / youtu.be / embed link
  const m = /^[\w-]{11}$/.exec(s) || /(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live|v)\/)([\w-]{11})/.exec(s);
  if (!m) throw new Error('not a video link');
  return m[1] || m[0];
};
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const stamp = () => new Date().toISOString().slice(11, 19);
fs.mkdirSync(outDir, { recursive: true });
const report = (o) => fs.appendFileSync(path.join(outDir, '_report.jsonl'), `${JSON.stringify({ at: new Date().toISOString(), ...o })}\n`);

const ids = [];
for (const line of fs.readFileSync(listFile, 'utf8').split('\n')) {
  const s = line.trim();
  if (!s || s.startsWith('#')) continue;
  try { const id = retrieveVideoId(s); if (!ids.includes(id)) ids.push(id); } catch { console.log(`skip (not a video link): ${s.slice(0, 60)}`); report({ input: s.slice(0, 100), status: 'bad-link' }); }
}
const todo = ids.filter((id) => !fs.existsSync(path.join(outDir, `${id}.txt`)));
console.log(`${stamp()} ${ids.length} videos, ${ids.length - todo.length} already done, ${todo.length} to do`);

const WAITS = [600, 1800, 3600]; // minutes of patience after "too many requests"
const today = new Date().toLocaleDateString('en-CA');
const doneToday = () => (fs.existsSync(path.join(outDir, '_report.jsonl')) ? fs.readFileSync(path.join(outDir, '_report.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [])
  .filter((r) => r.status === 'ok' && new Date(r.at).toLocaleDateString('en-CA') === today).length;
const daily = num('daily', Infinity);
let n = 0;
for (const id of todo) {
  if (doneToday() >= daily) { console.log(`${stamp()} daily limit of ${daily} reached; ${todo.length - n} left for another day`); break; }
  n += 1;
  for (let attempt = 0; ; attempt += 1) {
    try {
      const segments = await fetchTranscript(id);
      const text = toPlainText(segments, '\n', { timestamps: flags.includes('--time'), stripSoundTags: true });
      fs.writeFileSync(path.join(outDir, `${id}.txt`), text, 'utf8');
      report({ id, status: 'ok', chars: text.length, lang: segments[0]?.lang });
      console.log(`${stamp()} [${n}/${todo.length}] ${id} ok (${text.length} chars)`);
      break;
    } catch (e) {
      if (e.constructor.name === 'YoutubeTranscriptTooManyRequestError') {
        if (attempt >= WAITS.length) { console.log(`${stamp()} still blocked after ${WAITS.length} waits: stopping. Run again later.`); report({ id, status: 'blocked-stop' }); process.exit(2); }
        console.log(`${stamp()} too many requests: waiting ${WAITS[attempt] / 60} min`);
        await sleep(WAITS[attempt]);
        continue;
      }
      const none = /NotAvailable|Disabled|VideoUnavailable/.test(e.constructor.name);
      report({ id, status: none ? 'no-captions' : 'failed', error: `${e.constructor.name}: ${e.message}`.slice(0, 160) });
      console.log(`${stamp()} [${n}/${todo.length}] ${id} ${none ? 'no captions' : `FAILED ${e.constructor.name}`}`);
      break;
    }
  }
  if (n < todo.length && doneToday() < daily) await sleep(min + Math.random() * (max - min));
}
const rows = fs.readFileSync(path.join(outDir, '_report.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const count = (s) => rows.filter((r) => r.status === s).length;
console.log(`${stamp()} finished: ${count('ok')} ok, ${count('no-captions')} without captions, ${count('failed')} failed`);
