import { writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { DICTIONARY } from '../src/shared/words/dictionary.ts';

const source = 'https://kaikki.org/dictionary/English/kaikki.org-dictionary-English.jsonl.gz';
const outPath = new URL('../src/shared/words/glossary.ts', import.meta.url);
const wanted = new Set(DICTIONARY);
const badTags = new Set([
  'slang',
  'obsolete',
  'archaic',
  'rare',
  'dated',
  'uncommon',
  'vulgar',
  'offensive',
  'derogatory',
  'alt-of',
  'form-of',
]);

const speech = new Map([
  ['adj', 'adjective'],
  ['adv', 'adverb'],
  ['intj', 'interjection'],
  ['prep', 'preposition'],
  ['conj', 'conjunction'],
  ['pron', 'pronoun'],
  ['det', 'determiner'],
  ['num', 'numeral'],
]);

/** @type {Map<string, { phonetic: string, pos: string, definition: string, example: string, score: number }>} */
const best = new Map();

function clean(value) {
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.endsWith('"') && !text.startsWith('"')) return text.slice(0, -1).trim();
  return text;
}

function headword(line) {
  let depth = 0;
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (character === '"') {
      if (depth === 1 && line.startsWith('"word"', index)) {
        const found = /^"word"\s*:\s*"([a-z]+)"/.exec(line.slice(index, index + 48));
        if (found) return found[1];
      }
      index += 1;
      while (index < line.length) {
        if (line[index] === '\\') {
          index += 2;
          continue;
        }
        if (line[index] === '"') break;
        index += 1;
      }
      continue;
    }
    if (character === '{' || character === '[') depth += 1;
    else if (character === '}' || character === ']') depth -= 1;
  }
  return '';
}

function phoneticOf(sounds) {
  if (!Array.isArray(sounds)) return '';
  const pronounced = sounds.filter((sound) => typeof sound?.ipa === 'string' && sound.ipa.includes('/'));
  const american = pronounced.find((sound) =>
    (sound.tags ?? []).some((tag) => /american|\bus\b/i.test(String(tag)))
  );
  return clean((american ?? pronounced[0])?.ipa ?? '');
}

function badSense(sense) {
  const tags = [...(sense.tags ?? []), ...(sense.categories ?? [])].map((tag) => String(tag).toLowerCase());
  return tags.some((tag) => badTags.has(tag) || tag.includes('slang'));
}

function exampleOf(sense, word) {
  let quote = '';
  for (const item of sense.examples ?? []) {
    if (typeof item?.text !== 'string') continue;
    const text = clean(item.text);
    if (text.length < 12 || text.length > 180) continue;
    if (item.type === 'example') return text;
    if (!quote && text.toLowerCase().includes(word)) quote = text;
  }
  return quote;
}

function realGloss(glosses) {
  return glosses.find(
    (item) =>
      item.includes(' ') &&
      item.length >= 12 &&
      !/^(terms relating|alternative (spelling|form)|synonym of|see also|plural of|clipping of|initialism of|abbreviation of)\b/i.test(
        item.trim()
      )
  );
}

function consider(entry) {
  const word = entry.word;
  if (typeof word !== 'string' || !wanted.has(word)) return;
  const senses = Array.isArray(entry.senses) ? entry.senses : [];
  const ordinary = senses.filter((sense) => !badSense(sense));
  const pool = ordinary.length > 0 ? ordinary : senses;
  const phonetic = phoneticOf(entry.sounds);
  let definition = '';
  let fallback = '';
  let example = '';
  for (const sense of pool) {
    const glosses = (sense.glosses ?? []).filter((item) => typeof item === 'string');
    const phrase = realGloss(glosses) || glosses.find((item) => item.includes(' ') && item.length >= 12);
    if (!definition && realGloss(glosses)) definition = clean(realGloss(glosses));
    if (!fallback && phrase) fallback = clean(phrase);
    if (!example) example = exampleOf(sense, word);
  }
  if (!definition) definition = fallback;
  const pos = speech.get(entry.pos) || (typeof entry.pos === 'string' ? entry.pos : '');
  const current = best.get(word);
  const currentReal = current ? Boolean(realGloss([current.definition])) : false;
  if (!current) {
    best.set(word, { phonetic, pos, definition, example, score: 0 });
    return;
  }
  const useNewDefinition = !currentReal && definition.length > 0;
  best.set(word, {
    phonetic: current.phonetic || phonetic,
    pos: useNewDefinition ? pos : current.pos || pos,
    definition: useNewDefinition ? definition : current.definition,
    example: current.example || example,
    score: 0,
  });
}

function writeGlossary() {
  const quote = (value) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n')}'`;
  const lines = [
    '/**',
    ' * Pronunciation, part of speech, a short definition, and an example for each playable word.',
    ' * [phonetic, part of speech, definition, example]. Empty strings are missing from the source.',
    ' *',
    ' * Wording is from the English Wiktionary (https://en.wiktionary.org), under CC BY-SA 3.0,',
    ' * via the Kaikki extract (https://kaikki.org).',
    ' */',
    'export const GLOSSARY: Readonly<Record<string, readonly [string, string, string, string]>> = {',
  ];
  for (const word of [...best.keys()].sort()) {
    const row = best.get(word);
    lines.push(
      `  ${quote(word)}: [${quote(row.phonetic)}, ${quote(row.pos)}, ${quote(row.definition)}, ${quote(row.example)}],`
    );
  }
  lines.push('};', '');
  writeFileSync(outPath, lines.join('\n'));
}

const response = await fetch(source);
if (!response.ok || !response.body) throw new Error(`glossary source ${response.status}`);
const lines = createInterface({
  input: Readable.fromWeb(response.body).pipe(createGunzip()),
  crlfDelay: Infinity,
});

let seen = 0;
for await (const line of lines) {
  seen += 1;
  if (seen % 200000 === 0) process.stderr.write(`\r${seen} lines, ${best.size}/${wanted.size} words`);
  const word = headword(line);
  if (!wanted.has(word)) continue;
  try {
    consider(JSON.parse(line));
  } catch {
    // A broken line cannot fill this word. A later entry may.
  }
}

writeGlossary();
const rows = [...best.values()];
const count = (key) => rows.filter((row) => row[key]).length;
console.log(
  `\n${best.size}/${wanted.size} words, phonetic ${count('phonetic')}, pos ${count('pos')}, definition ${count('definition')}, example ${count('example')}`
);
