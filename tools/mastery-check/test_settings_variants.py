"""Point 9 — do the settings measured on real students make Learnova's mastery better?
Same data/splits as Test A and the same simulation as Test B, for a few setting variants.
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); os.chdir(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists("data/as.csv"):
    sys.exit("Missing data/as.csv - download the ASSISTments 2009-2010 skill builder file first (see README.md, step 2).")
if not os.path.exists("measured_settings_per_skill.csv"):
    sys.exit("Missing measured_settings_per_skill.csv - run test_a_real_students.py first (see README.md).")
import json
import numpy as np, pandas as pd
from sklearn.metrics import roc_auc_score, accuracy_score
from learnova_mastery import BKTSettings, bkt_update, bkt_predict

VARIANTS = {
    "current (start 10, learn 10, slip 10, guess 25)": (BKTSettings(0.10, 0.10, 0.10, 0.25), 0),
    "measured learn/slip (start 10, learn 13, slip 19, guess 25)": (BKTSettings(0.10, 0.135, 0.19, 0.25), 0),
    "current + at least 6 answers before Mastered": (BKTSettings(0.10, 0.10, 0.10, 0.25), 6),
    "measured learn/slip + at least 6 answers": (BKTSettings(0.10, 0.135, 0.19, 0.25), 6),
}

# ── Test A data, same split as test_a_real_students.py ──
RNG = np.random.default_rng(42)
df = pd.read_csv("data/as.csv", encoding="latin1", low_memory=False, usecols=["order_id", "user_id", "skill_name", "correct", "original"])
df = df.dropna(subset=["skill_name"]); df = df[(df.original == 1) & (df.correct.isin([0, 1]))]
df = df.drop_duplicates(subset=["order_id", "skill_name"]).sort_values("order_id")
counts = df.groupby("skill_name").user_id.nunique(); df = df[df.skill_name.isin(counts[counts >= 30].index)]
users = df.user_id.unique(); test_users = set(RNG.choice(users, size=int(len(users) * 0.2), replace=False))
test = df[df.user_id.isin(test_users)]
seqs = [g.correct.astype(int).tolist() for _, g in test.groupby(["user_id", "skill_name"], sort=False)]

def real_students(s, min_ans):
    y, p, after = [], [], []
    for ans in seqs:
        m = 0
        for i, a in enumerate(ans):
            y.append(a); p.append(bkt_predict(m, s))
            if m >= 95 and i >= min_ans: after.append(a)
            m = bkt_update(m, bool(a), s)
    y, p = np.array(y), np.array(p)
    return {"AUC": round(roc_auc_score(y, p), 3), "accuracy": round(accuracy_score(y, p >= 0.5), 3),
            "next_right_after_Mastered": round(float(np.mean(after)), 3)}

# ── Test B simulation, same generator as test_b_simulated_learners.py ──
measured = pd.read_csv("measured_settings_per_skill.csv")
def simulated(s, min_ans, seed=7):
    rng = np.random.default_rng(seed); out = []
    for _ in range(500 * 8):
        never = rng.random() < 0.15; row = measured.iloc[rng.integers(len(measured))]
        start, learn, slip = (0.0, 0.0, float(row.slip)) if never else (float(rng.uniform(0, 0.3)), float(row.learn), float(row.slip))
        knows = rng.random() < start; knew_from = 0 if knows else None
        m, first = 0, None
        for q in range(1, 19):
            right = rng.random() < ((1 - slip) if knows else 0.25)
            m = bkt_update(m, bool(right), s)
            if first is None and m >= 95 and q >= min_ans: first = (q, knows)
            if not knows and rng.random() < learn: knows = True; knew_from = q
        out.append((never, knew_from, knows, first, m >= 95))
    d = pd.DataFrame(out, columns=["never", "knew_from", "knows_end", "first", "end"])
    decl = d[d["first"].notna()]
    knowers = d[d.knew_from.notna()]
    delays = [r["first"][0] - r.knew_from for _, r in knowers.iterrows() if r["first"] is not None and r["first"][1]]
    return {"correct_when_says_Mastered": round(float(decl["first"].map(lambda x: x[1]).mean()), 3),
            "never_learners_wrongly_Mastered": round(float(d[d.never]["first"].notna().mean()), 3),
            "true_knowers_missed": round(float(knowers["first"].isna().mean()), 3),
            "avg_questions_to_spot": round(float(np.mean(delays)), 1)}

res = {name: {"real_students": real_students(s, k), "simulated": simulated(s, k)} for name, (s, k) in VARIANTS.items()}
json.dump(res, open("results_variants.json", "w"), indent=2)
print(json.dumps(res, indent=2))
