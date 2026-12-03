// ============================================================
// LABEL AGREEMENT (feedback point 5 — annotation consistency; used in points 6, 7 and 9)
// Two people label the same items separately. How much do they agree, beyond chance?
//
// 0) Make the labelling sheet for concept size (point 6) from an exported subject:
//      node tools/label-agreement.mjs --make-sheet subject.json
//    → concept-size-sheet.csv (item | definition | pdfs | label | note). Give each person their own copy.
//
// 1) Compare the two people:
//      node tools/label-agreement.mjs personA.csv personB.csv [--labels "too broad,right size,too narrow"]
//    Each file: a header row, then one row per item. Columns used:
//      item  (or "concept" / "question" / the first column) and  label  (or the second column).
//    → % agreement, Cohen's κ, a table of who said what, and label-agreement-to-settle.csv:
//      only the items where the two disagree, with an empty final_label column for the 3rd person.
//
// 2) After the 3rd person has filled final_label:
//      node tools/label-agreement.mjs personA.csv personB.csv --settled label-agreement-to-settle.csv
//    → labels-final.csv (agreed labels + settled ones) and the count of each label (e.g. % "right size").
//
// Works for any labels: too broad / right size / too narrow (point 6), keep / drop / rename (point 7, gold list review),
// right / wrong (point 9 D: Claude's marking vs a person's). Links have their own tool (link-accuracy.mjs --agreement).
// κ: 1 = perfect, 0 = no better than chance. Above 0.6 is usually called good ("substantial").
// ============================================================
import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const FLAGS = ['--labels', '--settled', '--make-sheet', '--out'];
const files = args.filter((a, i) => !a.startsWith('--') && !FLAGS.includes(args[i - 1]));
const outDir = flag('--out');

const usage = () => {
  console.log('Make the concept-size sheet:  node tools/label-agreement.mjs --make-sheet <subject.json>');
  console.log('Compare two people:           node tools/label-agreement.mjs <personA.csv> <personB.csv> [--labels "a,b,c"]');
  console.log('After the 3rd person settled: node tools/label-agreement.mjs <personA.csv> <personB.csv> --settled label-agreement-to-settle.csv');
};

// ── CSV helpers (comma or semicolon, quotes, Excel's BOM) ──
export const parseCsv = (text) => {
  text = String(text).replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/)[0] || '';
  const sep = !firstLine.includes(',') && firstLine.includes(';') ? ';' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ''));
};
const esc = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const toCsv = (rows) => '﻿' + rows.map(r => r.map(esc).join(',')).join('\r\n') + '\r\n';
const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** a labels file → [{item, key, label, row}] (key = item matched loosely; label lower-case) */
export const readLabels = (text, name = 'file') => {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error(`${name}: needs a header row and at least one item`);
  const head = rows[0].map(norm);
  let iItem = head.findIndex(h => ['item', 'concept', 'question', 'name'].includes(h)); if (iItem < 0) iItem = 0;
  let iLabel = head.findIndex(h => h === 'label'); if (iLabel < 0) iLabel = iItem === 0 ? 1 : 0;
  const seen = new Set(), out = [];
  rows.slice(1).forEach((r, n) => {
    const item = String(r[iItem] ?? '').trim();
    if (!item) return;
    const key = norm(item);
    if (seen.has(key)) throw new Error(`${name}: "${item}" appears twice (row ${n + 2})`);
    seen.add(key);
    out.push({ item, key, label: norm(r[iLabel]), row: n + 2 });
  });
  return out;
};

/** two people's labels → agreement numbers */
export const agreement = (a, b) => {
  const mb = new Map(b.map(x => [x.key, x]));
  const both = a.filter(x => mb.has(x.key) && x.label && mb.get(x.key).label);
  const onlyA = a.filter(x => !mb.has(x.key)).map(x => x.item);
  const ma = new Map(a.map(x => [x.key, x]));
  const onlyB = b.filter(x => !ma.has(x.key)).map(x => x.item);
  const blank = a.filter(x => mb.has(x.key) && (!x.label || !mb.get(x.key).label)).map(x => x.item);
  const n = both.length;
  const cats = [...new Set(both.flatMap(x => [x.label, mb.get(x.key).label]))].sort();
  const table = Object.fromEntries(cats.map(c => [c, Object.fromEntries(cats.map(d => [d, 0]))]));
  let agree = 0;
  const disagree = [];
  for (const x of both) {
    const y = mb.get(x.key);
    table[x.label][y.label]++;
    if (x.label === y.label) agree++; else disagree.push({ item: x.item, a: x.label, b: y.label });
  }
  const po = n ? agree / n : 0;
  const pe = n ? cats.reduce((s, c) => s + (both.filter(x => x.label === c).length / n) * (both.filter(x => mb.get(x.key).label === c).length / n), 0) : 0;
  const kappa = pe >= 1 ? (po === 1 ? 1 : 0) : (po - pe) / (1 - pe);
  return { n, agree, po, pe, kappa, cats, table, disagree, onlyA, onlyB, blank };
};

export const kappaWords = (k) => k < 0 ? 'worse than chance' : k < 0.01 ? 'no better than chance' : k <= 0.2 ? 'slight' : k <= 0.4 ? 'fair' : k <= 0.6 ? 'moderate' : k <= 0.8 ? 'substantial (good)' : 'almost perfect';

/** agreed labels + the 3rd person's decisions → final list; problems = items still without a final label */
export const settle = (a, b, settledText) => {
  const rows = parseCsv(settledText);
  const head = rows[0].map(norm);
  const iItem = Math.max(0, head.indexOf('item')), iFinal = head.indexOf('final_label');
  if (iFinal < 0) throw new Error('The settled file needs a final_label column (use label-agreement-to-settle.csv).');
  const decided = new Map(rows.slice(1).map(r => [norm(r[iItem]), norm(r[iFinal])]));
  const mb = new Map(b.map(x => [x.key, x]));
  const final = [], missing = [];
  for (const x of a) {
    const y = mb.get(x.key); if (!y) continue;
    if (x.label && x.label === y.label) final.push({ item: x.item, label: x.label, how: 'agreed' });
    else if (decided.get(x.key)) final.push({ item: x.item, label: decided.get(x.key), how: 'settled by 3rd person' });
    else missing.push(x.item);
  }
  return { final, missing };
};

/** an exported subject (.json) → rows for the concept-size sheet */
export const conceptSheet = (subjectText) => {
  let data; try { data = JSON.parse(String(subjectText).replace(/^﻿/, '')); } catch { throw new Error('Not valid JSON — use the file from Library → "⬇ Export subject".'); }
  if (data?.format !== 'learnova-subject' || !data.subject?.graph) throw new Error('Not a Learnova subject file — use Library → "⬇ Export subject".');
  const s = data.subject;
  const docName = Object.fromEntries((s.docs || []).map(d => [d.id, d.name]));
  return Object.values(s.graph.nodes || {}).map(n => [n.name, n.definition || '', (n.sourceDocIds || (n.sourceDocId ? [n.sourceDocId] : [])).map(d => docName[d] || d).join('; '), '', '']);
};

const pct = (x) => `${Math.round(x * 1000) / 10}%`;
const where = (f) => path.join(outDir || path.dirname(path.resolve(f)), '');

const isMain = process.argv[1]?.endsWith('label-agreement.mjs');
if (isMain) {
  try {
    const sheetFrom = flag('--make-sheet');
    if (sheetFrom) {
      const rows = conceptSheet(fs.readFileSync(sheetFrom, 'utf8'));
      const out = path.join(where(sheetFrom), 'concept-size-sheet.csv');
      fs.writeFileSync(out, toCsv([['item', 'definition', 'pdfs', 'label', 'note'], ...rows]));
      console.log(`${rows.length} concepts → ${out}`);
      console.log('Give each labeller their own copy (e.g. personA.csv, personB.csv). In the label column write one of:');
      console.log('  too broad   |   right size   |   too narrow');
      console.log('Rule: a concept is the smallest idea that can be explained in 5–10 minutes, tested with at least 3 questions, and would be a slide title.');
    } else if (files.length === 2) {
      const [fa, fb] = files;
      const A = readLabels(fs.readFileSync(fa, 'utf8'), path.basename(fa)), B = readLabels(fs.readFileSync(fb, 'utf8'), path.basename(fb));
      const r = agreement(A, B);
      const allowed = flag('--labels') ? flag('--labels').split(',').map(norm).filter(Boolean) : null;
      console.log(`Items labelled by both: ${r.n}${r.onlyA.length ? ` · only in ${path.basename(fa)}: ${r.onlyA.length}` : ''}${r.onlyB.length ? ` · only in ${path.basename(fb)}: ${r.onlyB.length}` : ''}${r.blank.length ? ` · left blank by someone: ${r.blank.length}` : ''}`);
      if (allowed) {
        const odd = [...new Set([...A, ...B].map(x => x.label).filter(l => l && !allowed.includes(l)))];
        if (odd.length) console.log(`⚠ Labels not in the allowed list: ${odd.join(', ')} — fix the spelling and run again.`);
      }
      if (!r.n) { console.log('Nothing to compare — check that both files use the same item names.'); process.exit(1); }
      console.log(`Agreement: ${r.agree} of ${r.n} (${pct(r.po)}) · chance agreement ${pct(r.pe)} · Cohen's κ = ${r.kappa.toFixed(2)} (${kappaWords(r.kappa)})`);
      console.log(`\nWho said what (rows = ${path.basename(fa)}, columns = ${path.basename(fb)}):`);
      const w = Math.max(12, ...r.cats.map(c => c.length));
      console.log(''.padEnd(w) + ' | ' + r.cats.map(c => c.padEnd(w)).join(' | '));
      for (const c of r.cats) console.log(c.padEnd(w) + ' | ' + r.cats.map(d => String(r.table[c][d]).padEnd(w)).join(' | '));
      const settledFile = flag('--settled');
      if (settledFile) {
        const s = settle(A, B, fs.readFileSync(settledFile, 'utf8'));
        const out = path.join(where(fa), 'labels-final.csv');
        fs.writeFileSync(out, toCsv([['item', 'label', 'how'], ...s.final.map(x => [x.item, x.label, x.how])]));
        const counts = {}; s.final.forEach(x => { counts[x.label] = (counts[x.label] || 0) + 1; });
        console.log(`\nFinal labels: ${s.final.length} items → ${out}`);
        for (const [l, c] of Object.entries(counts).sort((x, y) => y[1] - x[1])) console.log(`  ${l}: ${c} (${pct(c / s.final.length)})`);
        if (s.missing.length) console.log(`⚠ Still no final label for ${s.missing.length}: ${s.missing.slice(0, 8).join('; ')}${s.missing.length > 8 ? ' …' : ''}`);
      } else {
        const out = path.join(where(fa), 'label-agreement-to-settle.csv');
        fs.writeFileSync(out, toCsv([['item', 'label_A', 'label_B', 'final_label', 'note'], ...r.disagree.map(d => [d.item, d.a, d.b, '', ''])]));
        console.log(`\n${r.disagree.length} disagreement${r.disagree.length !== 1 ? 's' : ''} → ${out}`);
        console.log('A 3rd person fills final_label for each row, then run again with:  --settled ' + path.basename(out));
      }
    } else { usage(); process.exitCode = 1; }
  } catch (e) { console.log('Error: ' + e.message); process.exitCode = 1; }
}
