// node example/transcript.mjs <youtube link or id> [--time] [--keep-tags]  -> prints the transcript text
import { fetchTranscript, toPlainText } from '../dist/youtube-transcript-plus.mjs';
const [link, ...flags] = process.argv.slice(2);
if (!link) { console.error('usage: node example/transcript.mjs <link|id> [--time] [--keep-tags]'); process.exit(1); }
const segments = await fetchTranscript(link);
console.log(toPlainText(segments, '\n', { timestamps: flags.includes('--time'), stripSoundTags: !flags.includes('--keep-tags') }));
