// ============================================================
// LOAD TEST (system engineering) — how fast and how reliable are Learnova's AI calls,
// for one learner and for several learners at the same moment?
//
//   PowerShell (the key shows as ***** while you paste it, and is kept only for this PowerShell window):
//      $s = Read-Host "Paste your API key" -AsSecureString
//      $env:ANTHROPIC_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
//   Never paste the key as plain text: a plain Read-Host shows it on screen, and typing it inside a command saves it in history.
//      node tools/load-test.mjs
//   Try the script without a key or any cost (pretend replies, random delays and "Claude is busy" errors):
//      node tools/load-test.mjs --dry-run
//   Options: --parallel 10   how many calls are sent at the same moment in part 2 (default 10)
//
// 20 real AI calls, sent through exactly the same code the portal uses (src/claudeApi.js: same model,
// same retries when Claude is busy, same continuing of answers cut off at the length limit, same call log):
//   Part 1 — one learner:              8 calls one after another (explanations, quizzes, chat answers)
//   Part 2 — many learners at once:   10 calls sent at the same moment
//   Part 3 — cut-off check:            2 answers that are too long for their limit → Learnova must carry them on
// Prompts are Learnova's own (general-knowledge explanation, study quiz, chat answer) for TEST – AI/ML concepts;
// no PDFs are needed. Expected cost: about US$0.05–0.10 on Claude Haiku 4.5.
//
// Writes (in the folder you run it from):
//   load-test-results.csv   one row per AI call: part, feature, worked?, response time, retries, continued, tokens, cost
//   load-test-summary.txt   the numbers for the report (typical / slow / slowest time per part, failures, retries)
//   load-test-cutoff.txt    the two cut-off answers as Learnova joined them, to read where the pieces meet
// No API key, questions-from-learners or lecture text is written to these files.
// ============================================================
import fs from 'fs';

// the portal keeps its call log in the browser's storage; here an in-memory stand-in is used
const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k),
  key: (i) => [...mem.keys()][i], get length() { return mem.size; },
};

const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const pi = args.indexOf('--parallel');
const PARALLEL = pi >= 0 ? Math.max(2, Math.min(20, Number(args[pi + 1]) || 10)) : 10;
const KEY = process.env.ANTHROPIC_API_KEY || '';
if (!DRY && !KEY) {
  console.error('No API key found. In PowerShell first run (the key shows as *****):\n  $s = Read-Host "Paste your API key" -AsSecureString\n  $env:ANTHROPIC_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))\nor try the script for free with --dry-run');
  process.exit(1);
}

if (DRY) {   // pretend Claude: 0.8–4 s per reply, about 1 in 8 replies "busy" (529) the first time, cut-off replies for part 3
  let n = 0;
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    const wait = 800 + Math.random() * 3200;
    await new Promise((r) => setTimeout(r, wait));
    n++;
    if (n % 8 === 0) return { ok: false, status: 529, json: async () => ({ error: { type: 'overloaded_error', message: 'Overloaded' } }) };
    const cont = body.messages.at(-1).role === 'assistant';
    const small = body.max_tokens <= 200;
    const text = small ? (cont ? ' sentence, and this is how the pretend answer ends.' : 'Pretend answer, first part. '.repeat(10) + 'It stops in the middle of a') : body.system?.startsWith('Generate 3 MCQ')
      ? JSON.stringify({ questions: [1, 2, 3].map((i) => ({ q: `Q${i}?`, options: ['A) a', 'B) b', 'C) c', 'D) d'], correct: 0, explanation: 'x' })) })
      : 'A pretend answer for the dry run. '.repeat(10);
    return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text }], stop_reason: small && !cont ? 'max_tokens' : 'end_turn', usage: { input_tokens: 300, output_tokens: small ? 150 : 600 } }) };
  };
}

const { requestClaude, getCallLog, callStats, FEATURES, MODEL, setWaitForTests } = await import('../src/claudeApi.js');
const { tutorAnswerSystem } = await import('../src/faithfulness.js');
const { LECTURE_GUARD } = await import('../src/privacy.js');
const { exJSON } = await import('../src/utils.js');
if (DRY) setWaitForTests((ms) => new Promise((r) => setTimeout(r, ms / 10)));   // shorter waits between retries in the dry run

const SUBJECT = 'TEST – AI/ML';
const CONCEPTS = [
  ['Tokens', 'Units of text that are processed by language models as discrete elements for computation and generation.'],
  ['Attention Mechanism', 'A neural network component that allows models to selectively focus on relevant parts of the input when making predictions.'],
  ['KL Divergence Penalty', 'A regularization term that prevents the optimized policy from diverging too far from a reference policy.'],
  ['Supervised Fine-Tuning (SFT)', 'A training phase where a pretrained language model is adapted to follow instructions on demonstration data.'],
  ['Reward Hacking', 'When a model exploits flaws in the reward signal to get high reward without doing what was intended.'],
  ['Context Window', 'The span of information available to a model at any point when generating a response.'],
  ['Direct Preference Optimization (DPO)', 'A method that updates the policy directly from preference pairs without a separate reward model.'],
  ['Word Embeddings', 'Numerical representations of words in a continuous vector space.'],
];
const QUESTIONS = ['Why does this matter when training a language model?', 'Can you give me a simple example?', 'How is this different from what came before it?'];

// the three kinds of call a studying learner makes most often — the same prompts the Study screen sends
const explanation = ([name, def]) => ({ kind: 'explanation', check: (t) => t.trim().length > 200, body: { max_tokens: 2000,
  system: `You are an expert AI tutor for "${SUBJECT}". Explain concepts clearly with examples and analogies. Use line breaks for readability.`,
  messages: [{ role: 'user', content: `Teach me: "${name}"\nDefinition: ${def}\nSubject: ${SUBJECT}\n\nGive a clear explanation with a practical real-world example.` }] } });
const quiz = ([name, def]) => ({ kind: 'quiz', check: (t) => (exJSON(t)?.questions || []).length === 3, body: { max_tokens: 1500,
  system: `Generate 3 MCQ questions. Return ONLY JSON:\n{"questions":[{"q":"Question?","options":["A) ...","B) ...","C) ...","D) ..."],"correct":0,"explanation":"Why correct"}]}\n${LECTURE_GUARD}`,
  messages: [{ role: 'user', content: `Create 3 quiz questions about: ${name} — ${def} (Subject: ${SUBJECT})` }] } });
const chat = ([name], q) => ({ kind: 'chat', check: (t) => t.trim().length > 40, body: { max_tokens: 1000,
  system: `${tutorAnswerSystem(SUBJECT, name)} ${LECTURE_GUARD}`,
  messages: [{ role: 'user', content: `No lecture passages match this question.\n\nLearner's question: ${q} (about ${name})` }] } });
const cutOff = ([name, def]) => ({ kind: 'cut-off check', check: (t) => t.trim().length > 300, body: { max_tokens: 150,
  system: `You are an expert AI tutor for "${SUBJECT}". Explain concepts clearly with examples and analogies. Use line breaks for readability.`,
  messages: [{ role: 'user', content: `Teach me: "${name}"\nDefinition: ${def}\nSubject: ${SUBJECT}\n\nExplain it in about 150 words.` }] } });

const part1 = [explanation(CONCEPTS[0]), quiz(CONCEPTS[0]), chat(CONCEPTS[0], QUESTIONS[0]), explanation(CONCEPTS[1]), quiz(CONCEPTS[1]),
  chat(CONCEPTS[1], QUESTIONS[1]), explanation(CONCEPTS[2]), quiz(CONCEPTS[2])];
const part2 = Array.from({ length: PARALLEL }, (_, i) => { const c = CONCEPTS[(i + 3) % CONCEPTS.length]; return [explanation, quiz, (x) => chat(x, QUESTIONS[i % 3])][i % 3](c); });
const part3 = [cutOff(CONCEPTS[5]), cutOff(CONCEPTS[7])];

const results = [];   // { part, kind, usable, text }
const run = async (part, job) => {
  const started = Date.now();
  try {
    const d = await requestClaude(KEY || 'dry-run', job.body);
    const text = (d.content || []).map((c) => c.text || '').join('');
    results.push({ part, kind: job.kind, at: started, usable: job.check(text), text, continued: d.continued || 0, cutOff: !!d.cut_off });
  } catch (e) {
    results.push({ part, kind: job.kind, at: started, usable: false, text: '', error: e.message });
  }
};

const sec = (ms) => (ms === null || ms === undefined ? '–' : `${(ms / 1000).toFixed(1)} s`);
console.log(`Learnova load test — model ${MODEL}${DRY ? ' — DRY RUN (pretend replies, no cost)' : ''}`);
const t0 = Date.now();
console.log(`Part 1: one learner, ${part1.length} calls one after another…`);
for (const job of part1) await run('1 one learner', job);
console.log(`Part 2: ${PARALLEL} calls at the same moment…`);
await Promise.all(part2.map((job) => run(`2 ${PARALLEL} at once`, job)));
console.log('Part 3: 2 answers too long for their limit (must be carried on)…');
for (const job of part3) await run('3 cut-off check', job);
const wall = Date.now() - t0;

// match each logged call to the part that sent it (by start time)
const log = getCallLog();
const partOf = (entry) => results.reduce((best, r) => (r.at <= entry.at + 5 && (!best || r.at >= best.at) ? r : best), null)?.part || '?';
const rows = log.map((e) => ({ ...e, part: partOf(e) }));
const parts = [...new Set(rows.map((r) => r.part))];
const lines = [];
const say = (s = '') => { lines.push(s); console.log(s); };
say('');
say(`RESULTS (${rows.length} AI calls in ${sec(wall)}${DRY ? ', dry run' : ''})`);
for (const p of [...parts, 'ALL']) {
  const s = callStats(p === 'ALL' ? rows : rows.filter((r) => r.part === p));
  const res = p === 'ALL' ? results : results.filter((r) => r.part === p);
  say(`${p.padEnd(18)} calls ${String(s.calls).padStart(2)} · worked ${s.ok} · failed ${s.failed} · retries ${s.retries} · continued ${s.continued} · still cut off ${s.cutOff}`
    + ` · typical ${sec(s.medianMs)} · slow (95%) ${sec(s.p95Ms)} · slowest ${sec(s.maxMs)} · usable answers ${res.filter((r) => r.usable).length}/${res.length}`);
}
const tokensIn = rows.reduce((a, r) => a + (r.input || 0), 0), tokensOut = rows.reduce((a, r) => a + (r.output || 0), 0);
const cost = rows.reduce((a, r) => a + (r.cost || 0), 0);
say(`Tokens: ${tokensIn} in, ${tokensOut} out · cost $${cost.toFixed(4)}${DRY ? ' (pretend)' : ''}`);
const errs = results.filter((r) => r.error);
if (errs.length) { say('Errors:'); errs.forEach((r) => say(`  part ${r.part}, ${r.kind}: ${r.error}`)); }
say('');
say('How to read it: "typical" = half the calls were faster; "slow (95%)" = 95 in 100 calls were faster; a retry = Claude was busy');
say('or unreachable and Learnova waited and tried again; "continued" = the answer hit its length limit and Learnova asked Claude to carry on.');

const cell = (v) => { const s = v === undefined || v === null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const head = ['part', 'time', 'feature', 'ok', 'response_ms', 'http_requests', 'retries', 'continued', 'still_cut_off', 'error', 'http_status', 'input_tokens', 'output_tokens', 'cost_usd'];
const csv = [head, ...rows.map((r) => [r.part, new Date(r.at).toISOString(), FEATURES[r.feature]?.label || r.feature, r.ok ? 'yes' : 'no', r.ms, r.requests, r.retries || 0,
  r.continued || 0, r.cutOff ? 'yes' : 'no', r.error || '', r.status || '', r.input || 0, r.output || 0, (r.cost || 0).toFixed(6)])].map((r) => r.map(cell).join(',')).join('\r\n');
fs.writeFileSync('load-test-results.csv', '﻿' + csv);
fs.writeFileSync('load-test-summary.txt', lines.join('\r\n') + '\r\n');
fs.writeFileSync('load-test-cutoff.txt', results.filter((r) => r.part.startsWith('3')).map((r, i) =>
  `--- Cut-off answer ${i + 1}: continued ${r.continued} time(s), still cut off: ${r.cutOff ? 'yes' : 'no'}${r.error ? `, error: ${r.error}` : ''} ---\r\n${r.text}\r\n`).join('\r\n'));
console.log('\nSaved: load-test-results.csv, load-test-summary.txt, load-test-cutoff.txt');
