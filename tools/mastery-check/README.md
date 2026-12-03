# Mastery check — feedback points 9 and 10

These scripts test Learnova's mastery number (BKT) **outside the portal**, on public real-student data.
Nothing here changes the app.

| File | What it does | Feedback point |
|---|---|---|
| `learnova_mastery.py` | Exact Python copy of Learnova's mastery rule (`bktUpdate` in `src/utils.js`) and the old rule | 9 |
| `bkt_fit.py` | Measures the 4 BKT settings (start, learn, guess, slip) from real answers | 9, 10 |
| `test_a_real_students.py` | **Test A** — does mastery predict real students' next answer? Old rule vs BKT | 9 |
| `test_b_simulated_learners.py` | **Test B** — 500 fake learners × 8 concepts: does "Mastered" match who truly learned? | 9 |
| `test_settings_variants.py` | Would the settings measured on real students make Learnova better? | 9 |
| `realism_check.py` | **Point 10** — do the fake learners answer like real students? | 10 |

## Step 1 — install Python (once)
1. Download Python 3 from python.org. During setup tick **"Add python.exe to PATH"**.
2. In PowerShell, from `C:\learnova`:
   ```
   py -m pip install -r tools\mastery-check\requirements.txt
   ```

## Step 2 — download the real-student data (once)
1. Open the ASSISTments 2009–2010 **skill builder** data page:
   https://sites.google.com/site/assistmentsdata/home/2009-2010-assistment-data/skill-builder-data-2009-2010
2. Download the original skill builder CSV (about 525,000 rows, about 80 MB — not the "corrected/collapsed" one).
3. Save it as `tools\mastery-check\data\as.csv` (make the `data` folder).

The `data` folder is ignored by git (`.gitignore`), so the 80 MB file is never pushed to GitHub.

## Step 3 — run, in this order (from `C:\learnova`)
```
py tools\mastery-check\test_a_real_students.py
py tools\mastery-check\test_b_simulated_learners.py
py tools\mastery-check\test_settings_variants.py
py tools\mastery-check\realism_check.py
```
Test A takes about a minute (it measures the settings for 93 skills); the others take seconds.
Test A must run first: it writes `measured_settings_per_skill.csv`, which the other three use.

## What you should get (run on 20 Oct 2026 and again on 29 Oct 2026 — same numbers)
**Test A** (`results_a.json`) — 298,547 answers, 4,137 students, 93 skills, 20% of students held out:
- How well each rule predicts the next answer (AUC): old rule 0.615 · Learnova BKT 0.651 · BKT with settings measured on these students 0.709
- After "Mastered", the next answer was right: 81.5% (BKT, 95%) vs 81.4% (old rule, 75%)

**Test B** (`results_b.json`) — 500 fake learners × 8 concepts, 18 questions each:
- When BKT says Mastered it is right 95.9% (old rule 96.0%)
- True learners never marked Mastered: 11.4% (old rule 21.9%)
- Questions after truly learning until "Mastered": 5.5 (old rule 6.4)
- Pure guessers wrongly marked Mastered: 6.9% (old rule 4.9%)

**Settings variants** (`results_variants.json`) — settings measured on maths students made Learnova *worse* in its own
setup (more guessers wrongly Mastered), so the app keeps its own settings.

**Point 10 — realism** (`realism_results.json`, `realism_summary.csv`, `realism_learning_curve.csv`, `realism_chart.png`):
fake learners made with the measured settings vs the 8,484 real student–skill pairs Test A kept aside:
- % right overall: real 66.5 · fake 68.4
- Learning curve (% right on answers 1–10): on average 1.8 points apart
- Spread of student scores: almost the same (KS distance 0.03; 0 = identical)
- Small differences: fake learners recover after a wrong answer a little more often (+4.4 points) and reach
  "3 right in a row" a little less often (−5.5 points) — write these as limitations.
- The "Test B setup" column is meant to differ (new concepts start at 0–30%, 4-option guess 25%, 15% never learn).

## If Learnova's mastery settings ever change
Change `learnova_mastery.py` to match `src/utils.js` (BKT settings, 95% Mastered), then run the tests again.

## Points 9 C and 9 D (after the pilot) — no script needed
- **C:** Library → "Download answer log" from each pilot learner. It has mastery before/after every answer.
- **D:** put Claude's right/wrong marks and a person's marks for the same ~30 written answers in two files
  (`item,label` with labels right / wrong), then: `node tools\label-agreement.mjs claude.csv person.csv`
