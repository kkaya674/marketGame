#!/usr/bin/env node
/**
 * marketGame — dictionary sanity check (no dependencies).
 *
 *   node frontend/scripts/check-i18n.mjs
 *
 * Verifies:
 *  1. TR and EN dictionaries have the exact same key set (prints missing keys).
 *  2. No duplicate keys / empty strings inside either dictionary.
 *  3. Every literal `t('key')` referenced in the frontend source exists in the dictionary.
 *  4. Reports defined keys that are never referenced literally (may be used dynamically).
 *
 * Exit code 0 = all checks passed, 1 = at least one failure.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const staticDir = path.resolve(here, '..', 'static');
const i18nPath = path.join(staticDir, 'i18n.js');
const i18nSrc = fs.readFileSync(i18nPath, 'utf8');

// Import the real module through a data URL so Node never needs a package.json / bundler.
const mod = await import(`data:text/javascript;base64,${Buffer.from(i18nSrc).toString('base64')}`);
const { DICTS } = mod;

let failed = false;
const fail = (msg) => {
  failed = true;
  console.error(`  ✗ ${msg}`);
};
const ok = (msg) => console.log(`  ✓ ${msg}`);

/* ---- 1. key sets ---------------------------------------------------- */
const trKeys = new Set(Object.keys(DICTS.tr));
const enKeys = new Set(Object.keys(DICTS.en));
const missingInEn = [...trKeys].filter((k) => !enKeys.has(k));
const missingInTr = [...enKeys].filter((k) => !trKeys.has(k));

const localeOf = (src, name) => {
  const start = src.indexOf(`const ${name} = {`);
  if (start === -1) return '';
  const end = src.indexOf('\n};', start);
  return src.slice(start, end === -1 ? undefined : end);
};
const rawKey = /^\s*'([A-Za-z0-9_.-]+)':/gm;
const countKeys = (block) => {
  const counts = new Map();
  for (const m of block.matchAll(rawKey)) counts.set(m[1], (counts.get(m[1]) || 0) + 1);
  return counts;
};

console.log('marketGame i18n check');
console.log(`  source: ${path.relative(process.cwd(), i18nPath)}`);
console.log(`  TR keys: ${trKeys.size} · EN keys: ${enKeys.size}`);

if (missingInEn.length) fail(`missing in EN (${missingInEn.length}): ${missingInEn.join(', ')}`);
if (missingInTr.length) fail(`missing in TR (${missingInTr.length}): ${missingInTr.join(', ')}`);
if (!missingInEn.length && !missingInTr.length) ok(`key parity: TR (${trKeys.size}) == EN (${enKeys.size})`);

/* ---- 2. duplicates / empties --------------------------------------- */
for (const [lang, name] of [['tr', 'TR'], ['en', 'EN']]) {
  const counts = countKeys(localeOf(i18nSrc, name));
  const dups = [...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k);
  if (dups.length) fail(`duplicate keys in ${name}: ${dups.join(', ')}`);
  if (counts.size !== (lang === 'tr' ? trKeys.size : enKeys.size)) {
    fail(`${name}: source has ${counts.size} literal keys but module exposes ${lang === 'tr' ? trKeys.size : enKeys.size} (duplicate keys silently overwrite?)`);
  }
  const empties = Object.entries(DICTS[lang]).filter(([, v]) => typeof v !== 'string' || !v.trim()).map(([k]) => k);
  if (empties.length) fail(`empty values in ${name}: ${empties.join(', ')}`);
  if (!dups.length) ok(`${name}: no duplicate keys, no empty values`);
}

/* ---- 3. referenced keys exist -------------------------------------- */
const sourceFiles = [
  path.resolve(here, '..', 'app.js'),
  ...fs.readdirSync(staticDir).filter((f) => f.endsWith('.js') && f !== 'i18n.js').map((f) => path.join(staticDir, f)),
];
let literalTCalls = 0;
const undefinedRefs = [];
// Any quoted string literal in the source that equals a dictionary key counts as a
// reference: t('key'), fallback keys passed to errorMessage(err, 'err.…'),
// deferred validation messages ({ key: 'v.…' }) and toast keys.
const referenced = new Set();
for (const file of sourceFiles) {
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/\bt\(\s*'([A-Za-z0-9_.-]+)'/g)) {
    literalTCalls += 1;
    if (!trKeys.has(m[1])) undefinedRefs.push(`${m[1]} (${path.basename(file)})`);
  }
  for (const m of src.matchAll(/(['"])([A-Za-z][A-Za-z0-9_.-]{2,})\1/g)) {
    if (trKeys.has(m[2])) referenced.add(m[2]);
  }
}
if (undefinedRefs.length) fail(`referenced via t('…') but not defined: ${undefinedRefs.join(', ')}`);
else ok(`${literalTCalls} literal t('key') calls resolve; ${referenced.size} keys referenced by quoted name`);

/* ---- 3b. Turkish-character leak scan (leftover hardcoded Turkish copy) --- */
// Any Turkish-specific letter (ç ğ ı İ ö ş ü) in frontend JS outside the dictionary
// and outside comments almost always means a hardcoded UI string was left behind.
// index.html is excluded on purpose: its <noscript> notice is bilingual (JS is off).
const turkishRe = /[çğıöşüÇĞİÖŞÜ]/;
const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
let leaks = 0;
for (const file of sourceFiles) {
  const lines = stripComments(fs.readFileSync(file, 'utf8')).split('\n');
  lines.forEach((line, i) => {
    if (turkishRe.test(line)) {
      leaks += 1;
      console.error(`  ✗ hardcoded Turkish text outside the dictionary: ${path.basename(file)}:${i + 1}: ${line.trim().slice(0, 100)}`);
    }
  });
}
if (leaks) failed = true;
else ok('no hardcoded Turkish UI copy in JS outside static/i18n.js (brand name, units and data keys excepted)');

/* ---- 4. unused keys (informational; dynamic prefixes exist) -------- */
const dynamicPrefixes = [
  'role.', 'registerRole.', 'joinRole.', 'status.', 'gentype.', 'genstatus.', 'bidstatus.',
  'severity.', 'eventtype.', 'sort.', 'be.err.', 'be.field.', 'be.event.', 'lang.',
  'v.', 'help.step', 'lobby.step',
];
const unused = [...trKeys].filter((k) => !referenced.has(k) && !dynamicPrefixes.some((p) => k.startsWith(p)));
if (unused.length) console.log(`  ℹ ${unused.length} keys not referenced by name (review if intentional): ${unused.join(', ')}`);
else ok('every key is referenced by name or via a dynamic prefix (template / lookup table)');

console.log(failed ? '\nRESULT: FAILED' : '\nRESULT: OK');
process.exit(failed ? 1 : 0);
