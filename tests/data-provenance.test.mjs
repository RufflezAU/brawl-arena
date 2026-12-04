// Reference provenance of `src/sim/data/**`.
//
// `data` cites the reference expression behind every transcribed value in a `// ref ...` comment.
// This test re-checks those citations against `Brawl_Arena_Online.html` so a later edit cannot
// quietly point at something the reference does not contain:
//
//  1. every citation's identifiers and literals must exist in the reference source, and
//  2. most citations must appear in the reference verbatim (whitespace aside).
//
// The value side of the comparison (does the data carry the number the reference has?) is covered
// by `data-fidelity.test.mjs`, which asserts the actual values against the reference tables.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const REF_PATH = new URL('../Brawl_Arena_Online.html', import.meta.url);
const DATA_FILES = ['fighters.js', 'stages.js', 'items.js', 'tuning.js', 'controls.js'];

const ref = readFileSync(REF_PATH, 'utf8').replace(/\r\n/g, '\n');
const strip = (s) => s.replace(/\s+/g, '');
const refStripped = strip(ref);

/** Citation tokens that are shorthand for something the reference spells differently. */
const ALIASES = {
  rand: 'Math.random', // data writes `rand` where the reference has `Math.random()`
};

const TOKEN_RE = /#?[A-Za-z_$][A-Za-z0-9_$]*|\d*\.\d+|\d+/g;

function citations() {
  const out = [];
  for (const file of DATA_FILES) {
    const src = readFileSync(new URL(`../src/sim/data/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    for (const line of src.split('\n')) {
      const c = line.indexOf('//');
      if (c < 0) continue;
      const comment = line.slice(c);
      if (!/\bref\b/.test(comment)) continue;
      for (const m of comment.matchAll(/`([^`]+)`/g)) {
        const raw = m[1];
        const snippet = strip(raw);
        if (snippet.length < 4) continue;
        if (!/[=().*+\-/:?<>[\]{}]/.test(snippet)) continue; // a bare word is not a citation
        out.push({ file, raw, snippet });
      }
    }
  }
  return out;
}

test('every reference citation in the data modules points at something the reference contains', () => {
  const claims = citations();
  assert.ok(claims.length >= 120, `the data modules must keep citing the reference (found ${claims.length} citations)`);

  const tokenMisses = new Set();
  let verbatim = 0;
  for (const { file, raw, snippet } of claims) {
    if (refStripped.includes(snippet)) verbatim++;

    // Quoted literals (colours, ids) are checked whole; the rest is checked token by token.
    const literals = [...raw.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const literal of literals) {
      if (!ref.includes(literal)) tokenMisses.add(`${file}: '${literal}' (in \`${raw}\`)`);
    }
    const rest = raw.replace(/'[^']*'/g, ' ');
    for (const token of rest.match(TOKEN_RE) ?? []) {
      const resolved = ALIASES[token] ?? token;
      if (/^[\d.]/.test(resolved)) {
        const re = new RegExp(`(?<![\\d.])${resolved.replace('.', '\\.')}(?![\\d])`);
        if (!re.test(ref)) tokenMisses.add(`${file}: ${resolved} (in \`${raw}\`)`);
      } else if (!new RegExp(`\\b${resolved.replace('$', '\\$')}\\b`).test(ref)) {
        tokenMisses.add(`${file}: ${resolved} (in \`${raw}\`)`);
      }
    }
  }

  assert.deepEqual([...tokenMisses], [], 'every identifier and literal in a citation must exist in the reference');
  assert.ok(verbatim >= 90,
    `at least 90 citations must appear in the reference verbatim (found ${verbatim} of ${claims.length})`);
});
