// ============================================================
// CONCEPT ACCURACY (feedback point 7 — gold concept list; also used in point 6)
//
// 1) Merge the concept lists from several LLMs into one review sheet:
//      node tools/concept-accuracy.mjs --merge chatgpt-L01.csv gemini-L01.csv claude-L01.csv
//    Each list = the CSV answer to tools/gold-concepts-prompt.txt (columns concept, definition, page).
//    → gold-review-sheet.csv: one row per candidate concept, which lists found it, possible duplicates,
//      and empty label / new_name columns. Two people fill it separately (keep / drop / rename),
//      then: node tools/label-agreement.mjs personA.csv personB.csv --labels "keep,drop,rename"
//      A 3rd person settles; the final kept names become gold-concepts.csv (concept, pdf, other_names).
//
// 2) Score Learnova's concepts against the frozen gold list:
//      node tools/concept-accuracy.mjs gold-concepts.csv subject.json
//    subject.json = Library → "⬇ Export subject" of the test subject (or a concept list .csv to score one LLM).
//    → found X of Y gold concepts (recall), Z% of Learnova's concepts are gold concepts (precision), F1,
//      found per PDF, and three files: …-gold.csv (each gold concept: found or missed),
//      …-extra.csv (Learnova concepts not in the gold list), …-near-matches.csv (names that MAY be the same).
//    Write yes / no in the "same" column of the near-matches file, then run again with
//      --matches concept-accuracy-near-matches.csv
//
// Names are matched loosely (case, punctuation, plural "s", text in brackets) and through other_names.
// ============================================================
import fs from 'fs';
import path from 'path';
import { conceptKey, nearReason } from './graph-compare.mjs';
import { parseCsv, toCsv } from './label-agreement.mjs';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const FLAGS = ['--matches', '--out'];
const files = args.filter((a, i) => !a.startsWith('--') && !FLAGS.includes(args[i - 1]));
const outDir = flag('--out');
const norm = (s) => String(s ?? '').trim().toLowerCase();
const label = (f) => path.basename(f).replace(/\.(csv|json|txt)$/i, '');

// loose name key: graph-compare's key + British/American spelling ("Tokenisation" = "Tokenization")
const spell = (k) => k.replace(/isation/g, 'ization').replace(/ising\b/g, 'izing').replace(/ise\b/g, 'ize').replace(/yse\b/g, 'yze');
export const nameKey = (name) => spell(conceptKey(name));
const abbr = (name) => (String(name).match(/\(([A-Za-z0-9-]{2,10})\)/)?.[1] || '');
/** every key a name can be matched by: the name itself and its "(ABBR)" */
export const matchKeys = (name) => [nameKey(name), abbr(name) && nameKey(abbr(name))].filter(Boolean);

const usage = () => {
  console.log('Merge LLM lists:  node tools/concept-accuracy.mjs --merge <list1.csv> <list2.csv> [more…]');
  console.log('Score Learnova:   node tools/concept-accuracy.mjs <gold-concepts.csv> <subject.json> [--matches concept-accuracy-near-matches.csv]');
};

// ── readers ──
const col = (head, names) => head.findIndex(h => names.includes(norm(h)));
/** a concept list .csv → [{name, definition, page, pdf, other}] */
export const readList = (text, name = 'list') => {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error(`${name}: empty`);
  const head = rows[0];
  let iName = col(head, ['concept', 'item', 'name', 'concept_name']);
  const hasHeader = iName >= 0;
  if (!hasHeader) iName = 0;
  const iDef = col(head, ['definition']), iPage = col(head, ['page', 'pages']), iPdf = col(head, ['pdf', 'pdf_file', 'document']);
  const iOther = col(head, ['other_names', 'other names', 'aliases']);
  return rows.slice(hasHeader ? 1 : 0).map(r => ({
    name: String(r[iName] ?? '').trim(),
    definition: iDef >= 0 ? String(r[iDef] ?? '').trim() : '',
    page: iPage >= 0 ? String(r[iPage] ?? '').trim() : '',
    pdf: iPdf >= 0 ? String(r[iPdf] ?? '').trim() : '',
    other: iOther >= 0 ? String(r[iOther] ?? '').split(/[;|]/).map(s => s.trim()).filter(Boolean) : [],
  })).filter(x => x.name);
};
/** an exported subject (.json) → [{name, pdfs}] */
export const readExport = (text) => {
  let data; try { data = JSON.parse(String(text).replace(/^﻿/, '')); } catch { throw new Error('Not valid JSON — use the file from Library → "⬇ Export subject".'); }
  if (data?.format !== 'learnova-subject' || !data.subject?.graph) throw new Error('Not a Learnova subject file — use Library → "⬇ Export subject".');
  const s = data.subject;
  const docName = Object.fromEntries((s.docs || []).map(d => [d.id, d.name]));
  return Object.values(s.graph.nodes || {}).map(n => ({ name: n.name, pdfs: (n.sourceDocIds || (n.sourceDocId ? [n.sourceDocId] : [])).map(d => docName[d] || d) }));
};

// ── 1. merge ──
export const mergeLists = (lists) => {   // lists: [{source, items}]
  const byKey = new Map();
  for (const { source, items } of lists) {
    for (const it of items) {
      const k = nameKey(it.name);
      if (!k) continue;
      if (!byKey.has(k)) byKey.set(k, { name: it.name, sources: new Set(), definitions: [], pages: new Set() });
      const m = byKey.get(k);
      m.sources.add(source);
      if (it.definition && !m.definitions.includes(it.definition)) m.definitions.push(it.definition);
      if (it.page) m.pages.add(it.page);
      if (/\([^)]+\)/.test(it.name) && !/\([^)]+\)/.test(m.name)) m.name = it.name;   // prefer "Full Name (ABBR)"
    }
  }
  // "Reinforcement Learning from Human Feedback (RLHF)" and "RLHF" are the same concept → one row
  for (const [k, m] of [...byKey.entries()]) {
    const ak = abbr(m.name) && nameKey(abbr(m.name));
    const other = ak && ak !== k && byKey.get(ak);
    if (!other) continue;
    other.sources.forEach(x => m.sources.add(x)); other.pages.forEach(x => m.pages.add(x));
    other.definitions.forEach(d => { if (!m.definitions.includes(d)) m.definitions.push(d); });
    byKey.delete(ak);
  }
  const merged = [...byKey.values()].sort((a, b) => b.sources.size - a.sources.size || a.name.localeCompare(b.name));
  for (const m of merged) m.dupes = merged.filter(o => o !== m && nearReason(m.name, o.name)).map(o => `${o.name} (${nearReason(m.name, o.name)})`);
  return merged;
};

// ── 2. score ──
export const scoreConcepts = (gold, found, decisions = []) => {
  const keysOf = (g) => [g.name, ...g.other].flatMap(matchKeys);
  const goldKeys = gold.map(g => new Set(keysOf(g)));
  const yes = new Set(decisions.filter(d => norm(d.same) === 'yes').map(d => `${nameKey(d.gold)}|${nameKey(d.found)}`));
  const goldMatch = gold.map(() => null), foundMatch = found.map(() => null), duplicate = found.map(() => false);
  // exact (name or other name), then person-approved near matches
  const tryMatch = (test, how) => found.forEach((f, j) => {
    if (foundMatch[j] !== null || duplicate[j]) return;
    const i = gold.findIndex((g, gi) => test(g, gi, f));
    if (i < 0) return;
    if (goldMatch[i] === null) { goldMatch[i] = { j, how: how(gold[i], f) }; foundMatch[j] = i; }
    else duplicate[j] = true;   // a second Learnova concept for the same gold concept
  });
  tryMatch((g, gi, f) => matchKeys(f.name).some(k => goldKeys[gi].has(k)), (g, f) => nameKey(g.name) === nameKey(f.name) ? 'same name' : 'other name / abbreviation');
  tryMatch((g, gi, f) => yes.has(`${nameKey(g.name)}|${nameKey(f.name)}`), () => 'checked by a person');
  // possible matches a person should look at
  const decided = new Set(decisions.map(d => `${nameKey(d.gold)}|${nameKey(d.found)}`));
  const near = [];
  gold.forEach((g, i) => {
    if (goldMatch[i]) return;
    found.forEach((f, j) => {
      if (foundMatch[j] !== null || duplicate[j]) return;
      const why = [g.name, ...g.other].map(n => nearReason(n, f.name)).find(Boolean);
      if (why && !decided.has(`${nameKey(g.name)}|${nameKey(f.name)}`)) near.push({ gold: g.name, found: f.name, why });
    });
  });
  const matched = goldMatch.filter(Boolean).length;
  const recall = gold.length ? matched / gold.length : 0, precision = found.length ? matched / found.length : 0;
  const f1 = recall + precision ? 2 * recall * precision / (recall + precision) : 0;
  const perPdf = {};
  gold.forEach((g, i) => { const p = g.pdf || '(no pdf given)'; perPdf[p] = perPdf[p] || { gold: 0, found: 0 }; perPdf[p].gold++; if (goldMatch[i]) perPdf[p].found++; });
  return {
    gold: gold.length, found: found.length, matched, recall, precision, f1, perPdf, near,
    duplicates: found.filter((_, j) => duplicate[j]).map(f => f.name),
    goldRows: gold.map((g, i) => ({ concept: g.name, pdf: g.pdf, found: goldMatch[i] ? 'yes' : 'no', learnova_name: goldMatch[i] ? found[goldMatch[i].j].name : '', how: goldMatch[i]?.how || '' })),
    extraRows: found.map((f, j) => ({ f, j })).filter(({ j }) => foundMatch[j] === null).map(({ f, j }) => ({ concept: f.name, pdfs: (f.pdfs || []).join('; '), note: duplicate[j] ? 'second name for a gold concept already matched' : '' })),
  };
};

const pct = (x) => `${Math.round(x * 1000) / 10}%`;
const isMain = process.argv[1]?.endsWith('concept-accuracy.mjs');
if (isMain) {
  try {
    if (args.includes('--merge')) {
      if (files.length < 2) throw new Error('Give at least two lists to merge.');
      const lists = files.map(f => ({ source: label(f), items: readList(fs.readFileSync(f, 'utf8'), path.basename(f)) }));
      const merged = mergeLists(lists);
      const out = path.join(outDir || path.dirname(path.resolve(files[0])), 'gold-review-sheet.csv');
      fs.writeFileSync(out, toCsv([['item', 'found_by', 'how_many_lists', 'definitions', 'pages', 'possible_duplicate_of', 'label', 'new_name', 'note'],
        ...merged.map(m => [m.name, [...m.sources].join('; '), m.sources.size, m.definitions.join(' | '), [...m.pages].join('; '), m.dupes.join('; '), '', '', ''])]));
      lists.forEach(l => console.log(`${l.source}: ${l.items.length} concepts`));
      const n = lists.length;
      console.log(`\n${merged.length} different concepts → ${out}`);
      for (let k = n; k >= 1; k--) console.log(`  found by ${k} of ${n} lists: ${merged.filter(m => m.sources.size === k).length}`);
      const d = merged.filter(m => m.dupes.length).length;
      if (d) console.log(`  ${d} have a possible duplicate (see possible_duplicate_of) — reviewers can mark one "drop" or "rename"`);
      console.log('\nNext: give each reviewer a copy; label = keep / drop / rename (new_name when renaming). Then:');
      console.log('  node tools/label-agreement.mjs personA.csv personB.csv --labels "keep,drop,rename"');
    } else if (files.length === 2) {
      const [goldFile, foundFile] = files;
      const gold = readList(fs.readFileSync(goldFile, 'utf8'), path.basename(goldFile));
      const foundText = fs.readFileSync(foundFile, 'utf8');
      const found = /\.json$/i.test(foundFile) ? readExport(foundText) : readList(foundText, path.basename(foundFile)).map(x => ({ name: x.name, pdfs: x.pdf ? [x.pdf] : [] }));
      const mf = flag('--matches');
      const decisions = mf ? parseCsv(fs.readFileSync(mf, 'utf8')).slice(1).map(r => ({ gold: r[0], found: r[1], why: r[2] || '', same: r[3] })) : [];
      const r = scoreConcepts(gold, found, decisions);
      const dir = outDir || path.dirname(path.resolve(goldFile));
      const base = path.join(dir, 'concept-accuracy');
      fs.writeFileSync(`${base}-gold.csv`, toCsv([['concept', 'pdf', 'found', 'learnova_name', 'how'], ...r.goldRows.map(x => [x.concept, x.pdf, x.found, x.learnova_name, x.how])]));
      fs.writeFileSync(`${base}-extra.csv`, toCsv([['concept', 'pdfs', 'note'], ...r.extraRows.map(x => [x.concept, x.pdfs, x.note])]));
      if (!mf || r.near.length) fs.writeFileSync(`${base}-near-matches.csv`, toCsv([['gold_concept', 'learnova_concept', 'why', 'same'],
        ...decisions.map(d => [d.gold, d.found, d.why, d.same]), ...r.near.map(n => [n.gold, n.found, n.why, ''])]));
      console.log(`Gold list: ${r.gold} concepts · ${label(foundFile)}: ${r.found} concepts`);
      console.log(`Found ${r.matched} of ${r.gold} gold concepts — recall ${pct(r.recall)}`);
      console.log(`${r.matched} of ${r.found} of its concepts are gold concepts — precision ${pct(r.precision)}`);
      console.log(`F1 ${pct(r.f1)}`);
      if (Object.keys(r.perPdf).length > 1 || !r.perPdf['(no pdf given)']) {
        console.log('\nFound per PDF:');
        for (const [p, v] of Object.entries(r.perPdf)) console.log(`  ${p}: ${v.found} of ${v.gold} (${pct(v.gold ? v.found / v.gold : 0)})`);
      }
      if (r.duplicates.length) console.log(`\n${r.duplicates.length} Learnova concept(s) are a second name for a matched gold concept: ${r.duplicates.join('; ')}`);
      console.log(`\nSaved: ${base}-gold.csv (found / missed), ${base}-extra.csv (not in the gold list)`);
      if (r.near.length) console.log(`⚠ ${r.near.length} possible match(es) to check in ${base}-near-matches.csv — write yes/no in "same", then run again with --matches ${path.basename(base)}-near-matches.csv`);
    } else { usage(); process.exitCode = 1; }
  } catch (e) { console.log('Error: ' + e.message); process.exitCode = 1; }
}
