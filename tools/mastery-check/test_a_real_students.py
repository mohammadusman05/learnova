"""Point 9 — Test A: does Learnova's mastery predict real students' next answers?

Data: ASSISTments 2009-2010 skill-builder (public), one row per answer.
For every student x skill, answers are replayed in order through:
  1. Old Learnova rule  (per 3-question quiz averaging)  -> prediction = mastery%
  2. New Learnova BKT   (our 4 settings, per answer)     -> prediction = chance of a right answer
  3. BKT with settings measured from real students (pyBKT fit on 80% of students)
Everything is scored on the other 20% of students (never used for fitting).
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); os.chdir(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists("data/as.csv"):
    sys.exit("Missing data/as.csv - download the ASSISTments 2009-2010 skill builder file first (see README.md, step 2).")

import json, sys
import numpy as np, pandas as pd
from sklearn.metrics import roc_auc_score, accuracy_score, mean_squared_error
from learnova_mastery import BKTSettings, LEARNOVA, bkt_update, bkt_predict, old_quiz_update, js_round

RNG = np.random.default_rng(42)
df = pd.read_csv("data/as.csv", encoding="latin1", low_memory=False,
                 usecols=["order_id", "user_id", "skill_name", "correct", "original"])
raw_rows = len(df)
df = df.dropna(subset=["skill_name"])
df = df[(df.original == 1) & (df.correct.isin([0, 1]))]          # main questions only, right/wrong
df = df.drop_duplicates(subset=["order_id", "skill_name"]).sort_values("order_id")
# keep skills with enough students to fit settings
counts = df.groupby("skill_name").user_id.nunique()
df = df[df.skill_name.isin(counts[counts >= 30].index)]
users = df.user_id.unique()
test_users = set(RNG.choice(users, size=int(len(users) * 0.2), replace=False))
train, test = df[~df.user_id.isin(test_users)], df[df.user_id.isin(test_users)]
print(f"rows: {raw_rows:,} raw -> {len(df):,} used | students: {len(users):,} | skills: {df.skill_name.nunique()} | test answers: {len(test):,}")

# ── 3. measure the four settings from real students (train split only) ──
from bkt_fit import fit_skill
fitted = {}
for skill, g in train.groupby("skill_name"):
    seqs = [s.correct.astype(int).tolist() for _, s in g.groupby("user_id", sort=False)]
    fitted[skill] = fit_skill(seqs)
fitted_df = pd.DataFrame([{"skill": k, **vars(v)} for k, v in fitted.items()])   # skill name kept for the realism check (point 10)
print(f"measured settings for {len(fitted)} skills")

# ── replay the test students ──
y, p_old, p_new, p_fit = [], [], [], []
after_mastered_new, after_mastered_old = [], []   # was the NEXT answer right, once a method said "Mastered"?
for (uid, skill), g in test.groupby(["user_id", "skill_name"], sort=False):
    ans = g.correct.astype(int).tolist()
    s_fit = fitted.get(skill)
    # new rule (Learnova settings) and fitted-settings BKT — exact probability, no rounding, for the fitted one
    m_new = 0
    p_known_fit = s_fit.start if s_fit else None
    # old rule: updates after each block of 3 answers
    m_old = 0
    for i, a in enumerate(ans):
        y.append(a)
        p_new.append(bkt_predict(m_new))
        p_old.append(m_old / 100)
        if s_fit:
            p_fit.append(p_known_fit * (1 - s_fit.slip) + (1 - p_known_fit) * s_fit.guess)
        else:
            p_fit.append(bkt_predict(m_new))
        if m_new >= 95: after_mastered_new.append(a)
        if m_old >= 75: after_mastered_old.append(a)
        # update after the answer
        m_new = bkt_update(m_new, bool(a))
        if s_fit:
            pk = p_known_fit
            known = pk * (1 - s_fit.slip) / (pk * (1 - s_fit.slip) + (1 - pk) * s_fit.guess) if a else \
                    pk * s_fit.slip / (pk * s_fit.slip + (1 - pk) * (1 - s_fit.guess))
            p_known_fit = known + (1 - known) * s_fit.learn
        if (i + 1) % 3 == 0:                      # end of a 3-question quiz
            block = ans[i - 2:i + 1]
            m_old = old_quiz_update(m_old, js_round(sum(block) / 3 * 100))

y = np.array(y)
def score(p):
    p = np.array(p)
    return {"AUC": round(roc_auc_score(y, p), 3), "accuracy": round(accuracy_score(y, p >= 0.5), 3),
            "RMSE": round(mean_squared_error(y, p) ** 0.5, 3)}
res = {
    "data": {"answers_used": int(len(df)), "students": int(len(users)), "skills": int(df.skill_name.nunique()),
             "test_answers": int(len(test)), "base_rate_right": round(float(y.mean()), 3)},
    "old_rule": score(p_old),
    "learnova_bkt": score(p_new),
    "bkt_measured_settings": score(p_fit),
    "next_answer_right_after_Mastered": {
        "learnova_bkt_95": {"rate": round(float(np.mean(after_mastered_new)), 3), "n": len(after_mastered_new)},
        "old_rule_75": {"rate": round(float(np.mean(after_mastered_old)), 3), "n": len(after_mastered_old)}},
    "measured_settings_median": {k: round(float(fitted_df[k].median()), 3) for k in ["start", "learn", "slip", "guess"]},
    "measured_settings_IQR": {k: [round(float(fitted_df[k].quantile(.25)), 3), round(float(fitted_df[k].quantile(.75)), 3)] for k in ["start", "learn", "slip", "guess"]},
    "learnova_settings": vars(LEARNOVA),
}
json.dump(res, open("results_a.json", "w"), indent=2)
fitted_df.to_csv("measured_settings_per_skill.csv", index=False)
print(json.dumps(res, indent=2))
