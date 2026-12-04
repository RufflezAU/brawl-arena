// Throwaway resolver: stands in for src/sim/data/{controls,tuning}.js while `data`
// has not landed them. Only redirects when the real file is missing.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const real = (name) => {
  const p = fileURLToPath(new URL(`../../src/sim/data/${name}`, import.meta.url));
  return existsSync(p) ? pathToFileURL(p).href : null;
};

export async function resolve(specifier, context, next) {
  const m = /sim\/data\/(controls|tuning)\.js$/.exec(specifier);
  if (m) {
    const url = real(`${m[1]}.js`);
    if (url) return { url, shortCircuit: true, format: 'module' };
    return {
      url: new URL(`./stub-${m[1]}.mjs`, import.meta.url).href,
      shortCircuit: true,
      format: 'module',
    };
  }
  return next(specifier, context);
}
