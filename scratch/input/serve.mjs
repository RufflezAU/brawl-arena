// Throwaway static server for a real-browser check of the input module.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const root = process.cwd();
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const map = {
  '/src/sim/data/controls.js': existsSync(join(root, 'src/sim/data/controls.js')) ? null : '/scratch/input/stub-controls.mjs',
  '/src/sim/data/tuning.js': existsSync(join(root, 'src/sim/data/tuning.js')) ? null : '/scratch/input/stub-tuning.mjs',
};

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/') {
      const entries = Object.entries(map).filter(([, v]) => v).map(([k, v]) => [k, v]);
      const html = `<!doctype html><meta charset="utf-8"><title>input check</title>
<body><script type="importmap">${JSON.stringify({ imports: Object.fromEntries(entries) })}</script>
<script type="module">
import { createInput } from '/src/client/input/index.js';
const input = createInput({});
window.__input = input;
window.__frames = [];
window.__events = [];
input.onChange((e) => window.__events.push(e));
window.__poll = () => { const f = input.poll(); window.__frames.push(f); return f; };
window.__ready = true;
</script></body>`;
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(html);
      return;
    }
    const file = normalize(join(root, url.pathname));
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    await stat(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404);
    res.end('not found');
  }
}).listen(4188, '127.0.0.1', () => console.log('input check on http://127.0.0.1:4188/'));
