import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));
const licenseFile = 'dependency-licenses.md';
const result = await build({
  root,
  define: { 'import.meta.env.OFFLINE_EXPORT': 'true' },
  build: {
    write: false,
    sourcemap: false,
    modulePreload: false,
    assetsInlineLimit: Infinity,
    license: { fileName: licenseFile },
    rolldownOptions: {
      output: { codeSplitting: false },
    },
  },
});
const [bundle] = Array.isArray(result) ? result : [result];
const chunk = bundle.output.find(file => file.type === 'chunk' && file.isEntry);
const shell = bundle.output.find(file => file.type === 'asset' && file.fileName === 'index.html');
const licenses = bundle.output.find(file => file.type === 'asset' && file.fileName === licenseFile);
if (!chunk || !shell || !licenses || bundle.output.length !== 3 || chunk.imports.length || chunk.dynamicImports.length) {
  throw new Error('Offline export requires one HTML page, one self-contained JavaScript bundle and dependency licenses.');
}

const entryTag = `<script type="module" crossorigin src="./${chunk.fileName}"></script>`;
const template = String(shell.source);
if (template.split(entryTag).length !== 2) {
  throw new Error('Expected one client entry script in the built HTML.');
}

// Script elements are parsed as raw HTML text before the browser sees the JavaScript.
if (/<\/script|<!--/i.test(chunk.code)) {
  throw new Error('The JavaScript bundle contains markup that cannot be safely inlined.');
}
const check = spawnSync(process.execPath, ['--input-type=module', '--check'], {
  input: chunk.code,
  stdio: ['pipe', 'ignore', 'inherit'],
});
if (check.error) throw check.error;
if (check.status !== 0) throw new Error('The JavaScript bundle failed its syntax check.');

const licenseText = String(licenses.source).replaceAll('-->', '--&gt;');
const html = template.replace(entryTag, () => `<!--\n${licenseText}\n-->\n<script type="module">\n${chunk.code}\n</script>`);

const outputDir = join(root, 'dist-offline');
const output = join(outputDir, 'Brawl_Arena_Offline.html');
await mkdir(outputDir, { recursive: true });
await writeFile(output, html);
console.log(`Offline export: ${output} (${Buffer.byteLength(html).toLocaleString('en-US')} bytes)`);
