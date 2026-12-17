// node example/transcript.mjs <youtube link or id> [--time] [--keep-tags] [--proxy]
// Text only by default. --proxy sends the YouTube requests through a Webshare proxy (needs WEBSHARE_API_KEY), for IPs that YouTube blocks.
import { fetchTranscript, toPlainText } from '../dist/youtube-transcript-plus.mjs';
const [link, ...flags] = process.argv.slice(2);
if (!link) { console.error('usage: node example/transcript.mjs <link|id> [--time] [--keep-tags] [--proxy]'); process.exit(1); }

const config = {};
if (flags.includes('--proxy')) {
  const { Webshare, buildProxyUrl } = await import('@webshare-proxy/sdk');
  const { ProxyAgent, fetch: proxyFetch } = await import('undici');
  const page = await new Webshare().proxies.list({ mode: 'direct' }); // reads WEBSHARE_API_KEY
  const p = page.results[Math.floor(Math.random() * page.results.length)];
  if (!p) throw new Error('Webshare returned no proxies for this plan');
  const dispatcher = new ProxyAgent(buildProxyUrl({ mode: 'direct', proxyAddress: p.proxy_address, port: p.port, username: p.username, password: p.password }));
  const viaProxy = ({ url, method, body, headers, signal }) => proxyFetch(url, { method, body, headers, signal, dispatcher });
  Object.assign(config, { videoFetch: viaProxy, playerFetch: viaProxy, transcriptFetch: viaProxy, retries: 2 });
}

const segments = await fetchTranscript(link, config);
console.log(toPlainText(segments, '\n', { timestamps: flags.includes('--time'), stripSoundTags: !flags.includes('--keep-tags') }));
