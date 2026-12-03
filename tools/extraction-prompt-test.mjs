// ============================================================
// EXTRACTION PROMPT TEST (mid-sem promise: "prompt v1 vs v2 for concept extraction"; feedback points 6 and 7)
//
//   PowerShell (the key shows as ***** while you paste it, and is kept only for this PowerShell window):
//      $s = Read-Host "Paste your API key" -AsSecureString
//      $env:ANTHROPIC_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
//   Never paste the key as plain text: a plain Read-Host shows it on screen, and typing it inside a command saves it in history.
//      node tools/extraction-prompt-test.mjs <folder-with-the-PDFs>
//   Try it without a key or any cost (pretend replies):  add --dry-run
//
// Runs the same PDFs (in name order, like the TEST – AI/ML subject: Session 1 → 4) through three extraction methods
// and saves each concept list, so each can be scored against the frozen gold list with tools/concept-accuracy.mjs:
//   v1  = the MID-SEM method (code of 2 Oct 2026, commit baeface): one call per PDF, its prompt ("5-15 concepts"),
//         only the first 3,000 characters of each PDF, default temperature; a name already found counts once
//   v1w = the same mid-sem prompt, but given the WHOLE PDF text (shows how much was lost by the 3,000-character cut)
//   v2  = TODAY's method (after feedback point 6): the concept definition prompt on every part of the PDF, temperature 0,
//         duplicates merged by the same AI merge step the portal uses (src/conceptExtraction.js, UploadScreen.jsx)
// Both prompts were written before the gold list existed (gold list: 30 Nov – 1 Dec 2026), so neither was tuned on it.
// The PDF text is read the same way for all three (the portal's pdf.js reader), so only the extraction step differs.
// Nothing is changed in the portal or in any subject. Expected cost: about US$0.10–0.20 (Claude Haiku 4.5).
//
// Writes (in the folder you run it from):
//   concepts-v1-midsem.csv, concepts-v1w-midsem-whole-text.csv, concepts-v2-today.csv   (concept, definition, pdf)
//   extraction-prompt-test-summary.txt                                                    (counts per PDF and method)
// ============================================================
import fs from 'fs';
import path from 'path';

const mem = new Map();   // the portal's code keeps counters in browser storage; an in-memory stand-in is used here
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i], get length() { return mem.size; } };

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const pdfDir = args.find((a) => !a.startsWith('--'));
const KEY = process.env.ANTHROPIC_API_KEY || '';
if (!pdfDir || !fs.existsSync(pdfDir)) { console.log('Usage: node tools/extraction-prompt-test.mjs <folder-with-the-PDFs> [--dry-run]'); process.exit(1); }
if (!DRY && !KEY) { console.error('No API key found. In PowerShell first run (the key shows as *****):\n  $s = Read-Host "Paste your API key" -AsSecureString\n  $env:ANTHROPIC_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))\nor try the script for free with --dry-run'); process.exit(1); }

if (DRY) {   // pretend Claude: a few concepts per call, and an empty merge
  let n = 0;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    const sys = String(body.system || '');
    n++;
    const text = sys.startsWith('You decide which concepts are the SAME')
      ? '{"sameAsExisting":[],"duplicatesWithinNew":[]}'
      : JSON.stringify({ topic: 'Pretend', concepts: [`Concept ${n}`, 'Attention Mechanism', 'Tokens'].map((name) => ({ name, definition: 'A pretend definition.', importance: 0.5, difficulty: 0.5 })) });
    return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 200 } }) };
  };
}

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const { itemsToText } = await import('../src/pdfText.js');
const { EXTRACT_PROMPT, MERGE_PROMPT, stripRepeatedLines, joinPagesWithMarkers, removePageMarkers, splitIntoPartsWithOffsets, combineConcepts, planMerge, normalizeName } = await import('../src/conceptExtraction.js');
const { makeCaller, usageSummary, MODEL } = await import('../src/claudeApi.js');
const { exJSON } = await import('../src/utils.js');
const callClaude = makeCaller(KEY || 'dry-run');

// the mid-sem prompt, word for word from src/UploadScreen.jsx at commit baeface (2 Oct 2026)
const V1_PROMPT = `Extract key concepts from lecture text. Return ONLY valid JSON:\n{"topic":"Topic Name","concepts":[{"id":"c_unique","name":"Name","definition":"One clear sentence","importance":0.8,"difficulty":0.5}],"relationships":[{"source":"id","target":"id","type":"prerequisite"}]}\nRules: 5-15 concepts, unique short ids starting with c_, prerequisite only where genuinely required, JSON only.`;

// ── read every PDF the same way the portal does (text layer, watermark/footer removal) ──
const files = fs.readdirSync(pdfDir).filter((f) => f.toLowerCase().endsWith('.pdf')).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
if (!files.length) { console.log(`No PDFs in ${pdfDir}`); process.exit(1); }
const docs = [];
for (const f of files) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(pdfDir, f))), verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) pages.push(itemsToText((await (await pdf.getPage(i)).getTextContent()).items));
  docs.push({ name: f, text: removePageMarkers(stripRepeatedLines(joinPagesWithMarkers(pages))).text, pages: pdf.numPages });
}
console.log(`Extraction prompt test — model ${MODEL}${DRY ? ' — DRY RUN (pretend replies, no cost)' : ''}`);
docs.forEach((d) => console.log(`  ${d.name}: ${d.pages} pages, ${d.text.length} characters of text`));

// ── v1 / v1w: mid-sem prompt, one call per PDF; a name already found (same words) counts once ──
const runV1 = async (label, cut) => {
  const list = [], seen = new Set(), perPdf = {};
  for (const d of docs) {
    let parsed = null;
    try { parsed = exJSON(await callClaude(V1_PROMPT, `Extract concepts from:\n\n${cut ? d.text.substring(0, 3000) : d.text}`)); }
    catch (e) { console.log(`  ${label} ${d.name}: ${e.message}`); }
    let added = 0;
    for (const c of parsed?.concepts || []) {
      const k = normalizeName(c?.name);
      if (!k || seen.has(k)) continue;
      seen.add(k); added++;
      list.push({ concept: String(c.name).trim(), definition: String(c.definition || '').trim(), pdf: d.name });
    }
    perPdf[d.name] = added;
    console.log(`  ${label} ${d.name}: ${parsed?.concepts?.length ?? 'no valid reply'} returned, ${added} new`);
  }
  return { list, perPdf };
};

// ── v2: today's method — every part, then the same AI merge as the portal (planMerge) ──
const runV2 = async () => {
  const nodes = [], perPdf = {};   // nodes: {id, name, definition, pdf}
  for (const d of docs) {
    const parts = splitIntoPartsWithOffsets(d.text, 6000).map((p) => p.text);
    const results = [];
    for (let i = 0; i < parts.length; i += 3) {
      await Promise.all(parts.slice(i, i + 3).map(async (p, j) => {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const parsed = exJSON(await callClaude(EXTRACT_PROMPT, `Part ${i + j + 1} of ${parts.length}:\n\n${p}` + (attempt ? '\n\nReply with the JSON only.' : ''), 2500, 0));
            if (parsed && Array.isArray(parsed.concepts)) { results[i + j] = parsed; return; }
          } catch (e) { console.log(`  v2 ${d.name} part ${i + j + 1}: ${e.message}`); return; }
        }
      }));
    }
    const found = combineConcepts(results).map((c, i) => ({ ...c, localId: `n${i + 1}` }));
    let llm = {};
    if (nodes.length || parts.length > 1) {
      const eIds = {};
      const existingList = nodes.map((n, i) => { eIds[`e${i + 1}`] = n.id; return `e${i + 1}: ${n.name} — ${n.definition || ''}`; }).join('\n');
      const newList = found.map((c) => `${c.localId}: ${c.name} — ${c.definition}`).join('\n');
      try {
        const parsed = exJSON(await callClaude(MERGE_PROMPT, `NEW:\n${newList}\n\nEXISTING:\n${existingList || '(none)'}`, 2000, 0)) || {};
        llm = { sameAsExisting: (parsed.sameAsExisting || []).map((p) => ({ new: p?.new, existing: eIds[p?.existing] })), duplicatesWithinNew: parsed.duplicatesWithinNew || [] };
      } catch { llm = {}; }
    }
    const plan = planMerge(found, nodes, llm);
    let added = 0;
    found.forEach((c, i) => { if (plan[c.localId]?.new === c.localId) { nodes.push({ id: `${d.name}_c${i + 1}`, name: c.name, definition: c.definition, pdf: d.name }); added++; } });
    perPdf[d.name] = added;
    console.log(`  v2 ${d.name}: ${parts.length} part(s), ${found.length} found, ${added} new after merging`);
  }
  return { list: nodes.map((n) => ({ concept: n.name, definition: n.definition, pdf: n.pdf })), perPdf };
};

console.log('v1 (mid-sem method: first 3,000 characters)…');
const v1 = await runV1('v1 ', true);
console.log('v1w (mid-sem prompt, whole PDF)…');
const v1w = await runV1('v1w', false);
console.log('v2 (today\'s method)…');
const v2 = await runV2();

const cell = (v) => { const s = v === undefined || v === null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const save = (file, list) => fs.writeFileSync(file, '﻿' + [['concept', 'definition', 'pdf'], ...list.map((c) => [c.concept, c.definition, c.pdf])].map((r) => r.map(cell).join(',')).join('\r\n'));
save('concepts-v1-midsem.csv', v1.list);
save('concepts-v1w-midsem-whole-text.csv', v1w.list);
save('concepts-v2-today.csv', v2.list);

const u = usageSummary().all;
const lines = [`Extraction prompt test${DRY ? ' (dry run)' : ''} — ${new Date().toISOString()} — model ${MODEL}`, '',
  `${'PDF'.padEnd(22)} v1 mid-sem   v1w whole text   v2 today`,
  ...docs.map((d) => `${d.name.padEnd(22)} ${String(v1.perPdf[d.name]).padStart(10)}   ${String(v1w.perPdf[d.name]).padStart(14)}   ${String(v2.perPdf[d.name]).padStart(8)}`),
  `${'TOTAL concepts'.padEnd(22)} ${String(v1.list.length).padStart(10)}   ${String(v1w.list.length).padStart(14)}   ${String(v2.list.length).padStart(8)}`, '',
  `AI calls ${u.calls} · tokens ${u.input} in, ${u.output} out · cost $${u.cost.toFixed(4)}${DRY ? ' (pretend)' : ''}`,
  'Next: score each list against the gold list, e.g.  node tools/concept-accuracy.mjs gold-concepts.csv concepts-v2-today.csv'];
fs.writeFileSync('extraction-prompt-test-summary.txt', lines.join('\r\n') + '\r\n');
console.log('\n' + lines.join('\n'));
console.log('\nSaved: concepts-v1-midsem.csv, concepts-v1w-midsem-whole-text.csv, concepts-v2-today.csv, extraction-prompt-test-summary.txt');
