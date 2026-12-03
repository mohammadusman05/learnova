"""Point 10 — Synthetic learner realism: do our fake learners answer like real students?

The point 9 tests use fake ("synthetic") learners made with the BKT rules: each fake learner either
knows a skill or not, guesses / slips with some chance, and may learn after every question.
Question (feedback point 10): are those fake learners realistic?

What this script does:
  1. Real students = the 20% of ASSISTments students that Test A kept aside (never used for fitting).
  2. For every real student x skill, it makes a fake student for the SAME skill with the SAME number of
     answers, using the BKT settings measured from the OTHER 80% of real students (Test A's file
     measured_settings_per_skill.csv).                                   -> "fake (measured settings)"
  3. It also makes fake students the way Test B does for Learnova (learn/slip measured, but starting
     knowledge 0-30% because Learnova concepts are new, guess 25% for 4-option quizzes, 15% never learn).
                                                                          -> "fake (Test B setup)"
  4. It compares real vs fake on simple patterns:
       - % right overall
       - % right on the 1st, 2nd, ... 10th answer        (the learning curve)
       - % right straight after a wrong answer
       - % of students who reach 3 right in a row, and on which answer
       - how scores spread across students (10th / 25th / 50th / 75th / 90th percentile)
Run it after test_a_real_students.py:   python realism_check.py
Results: realism_results.json, realism_learning_curve.csv, realism_summary.csv, realism_chart.png
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); os.chdir(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists("data/as.csv"):
    sys.exit("Missing data/as.csv - download the ASSISTments 2009-2010 skill builder file first (see README.md, step 2).")
if not os.path.exists("measured_settings_per_skill.csv"):
    sys.exit("Missing measured_settings_per_skill.csv - run test_a_real_students.py first (see README.md).")

import json
import numpy as np, pandas as pd

measured = pd.read_csv("measured_settings_per_skill.csv")
if "skill" not in measured.columns:
    sys.exit("measured_settings_per_skill.csv has no skill names - run test_a_real_students.py again (new version).")
settings = {r.skill: r for r in measured.itertuples()}

# ── 1. the same real students Test A kept aside (same filtering, same random split) ──
RNG_SPLIT = np.random.default_rng(42)
df = pd.read_csv("data/as.csv", encoding="latin1", low_memory=False, usecols=["order_id", "user_id", "skill_name", "correct", "original"])
df = df.dropna(subset=["skill_name"])
df = df[(df.original == 1) & (df.correct.isin([0, 1]))]
df = df.drop_duplicates(subset=["order_id", "skill_name"]).sort_values("order_id")
counts = df.groupby("skill_name").user_id.nunique()
df = df[df.skill_name.isin(counts[counts >= 30].index)]
users = df.user_id.unique()
test_users = set(RNG_SPLIT.choice(users, size=int(len(users) * 0.2), replace=False))
test = df[df.user_id.isin(test_users)]
real = [(skill, g.correct.astype(int).tolist()) for (uid, skill), g in test.groupby(["user_id", "skill_name"], sort=False) if skill in settings]

# ── 2 + 3. fake students: same skill, same number of answers ──
RNG = np.random.default_rng(10)
def fake_sequence(n, start, learn, guess, slip, never=False):
    knows = (not never) and RNG.random() < start
    out = []
    for _ in range(n):
        out.append(int(RNG.random() < ((1 - slip) if knows else guess)))
        if not knows and not never and RNG.random() < learn:
            knows = True
    return out

fake_measured, fake_testb = [], []
for skill, seq in real:
    s = settings[skill]
    fake_measured.append(fake_sequence(len(seq), s.start, s.learn, s.guess, s.slip))
    never = RNG.random() < 0.15                                     # Test B: 15% never learn
    fake_testb.append(fake_sequence(len(seq), RNG.uniform(0, 0.3), s.learn, 0.25, s.slip, never))
real_seqs = [seq for _, seq in real]
GROUPS = {"real students": real_seqs, "fake (measured settings)": fake_measured, "fake (Test B setup)": fake_testb}

# ── 4. patterns ──
MAX_T = 10
def patterns(seqs):
    allans = np.concatenate([np.array(s) for s in seqs])
    curve = []
    for t in range(MAX_T):
        vals = [s[t] for s in seqs if len(s) > t]
        curve.append(float(np.mean(vals)) if vals else float("nan"))
    after_wrong = [s[i + 1] for s in seqs for i in range(len(s) - 1) if s[i] == 0]
    first3 = []
    for s in seqs:
        run = 0; hit = None
        for i, a in enumerate(s):
            run = run + 1 if a else 0
            if run == 3: hit = i + 1; break
        first3.append(hit)
    reached = [h for h in first3 if h is not None]
    scores = np.array([np.mean(s) for s in seqs if len(s) >= 3])   # students with at least 3 answers
    return {
        "pct_right_overall": round(float(allans.mean()) * 100, 1),
        "pct_right_by_answer": [round(c * 100, 1) for c in curve],
        "pct_right_after_a_wrong_answer": round(float(np.mean(after_wrong)) * 100, 1) if after_wrong else None,
        "pct_reaching_3_in_a_row": round(len(reached) / len(seqs) * 100, 1),
        "median_answer_where_3_in_a_row_is_reached": float(np.median(reached)) if reached else None,
        "score_spread_percentiles_10_25_50_75_90": [round(float(np.percentile(scores, q)) * 100, 1) for q in (10, 25, 50, 75, 90)],
        "students": len(seqs), "answers": int(len(allans)),
    }
res = {name: patterns(seqs) for name, seqs in GROUPS.items()}

def ks(a, b):   # largest gap between two score distributions (0 = same, 1 = completely different)
    a, b = np.sort(a), np.sort(b); xs = np.union1d(a, b)
    return float(np.max(np.abs(np.searchsorted(a, xs, side="right") / len(a) - np.searchsorted(b, xs, side="right") / len(b))))
real_scores = np.array([np.mean(s) for s in real_seqs if len(s) >= 3])
gaps = {}
for name in ("fake (measured settings)", "fake (Test B setup)"):
    f, r = res[name], res["real students"]
    fake_scores = np.array([np.mean(s) for s in GROUPS[name] if len(s) >= 3])
    gaps[name] = {
        "overall_gap_points": round(f["pct_right_overall"] - r["pct_right_overall"], 1),
        "learning_curve_avg_gap_points": round(float(np.nanmean(np.abs(np.array(f["pct_right_by_answer"]) - np.array(r["pct_right_by_answer"])))), 1),
        "after_wrong_gap_points": round(f["pct_right_after_a_wrong_answer"] - r["pct_right_after_a_wrong_answer"], 1),
        "reach_3_in_a_row_gap_points": round(f["pct_reaching_3_in_a_row"] - r["pct_reaching_3_in_a_row"], 1),
        "score_spread_difference_KS": round(ks(real_scores, fake_scores), 3),
    }
res["gaps_vs_real"] = gaps
res["note"] = ("'fake (measured settings)' checks the BKT generator itself. 'fake (Test B setup)' is meant to differ: "
               "Learnova concepts are new (start 0-30%, ASSISTments students start ~70%), quizzes have 4 options (guess 25%), "
               "and 15% never learn - so its gaps show the effect of those deliberate choices, not a fault.")
json.dump(res, open("realism_results.json", "w"), indent=2)

# tables
rows = []
for t in range(MAX_T):
    rows.append({"answer_no": t + 1, **{name: res[name]["pct_right_by_answer"][t] for name in GROUPS}})
pd.DataFrame(rows).to_csv("realism_learning_curve.csv", index=False)
summary = []
for label, key in [("% right overall", "pct_right_overall"), ("% right after a wrong answer", "pct_right_after_a_wrong_answer"),
                   ("% reaching 3 right in a row", "pct_reaching_3_in_a_row"), ("median answer no. for 3 in a row", "median_answer_where_3_in_a_row_is_reached")]:
    summary.append({"pattern": label, **{name: res[name][key] for name in GROUPS}})
for i, q in enumerate((10, 25, 50, 75, 90)):
    summary.append({"pattern": f"student score, {q}th percentile", **{name: res[name]["score_spread_percentiles_10_25_50_75_90"][i] for name in GROUPS}})
pd.DataFrame(summary).to_csv("realism_summary.csv", index=False)

# chart
try:
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(11, 4.2))
    style = {"real students": ("#263238", "-", 2.6), "fake (measured settings)": ("#ff6f61", "--", 2), "fake (Test B setup)": ("#94a3b8", ":", 2)}
    for name in GROUPS:
        c, ls, lw = style[name]
        ax1.plot(range(1, MAX_T + 1), res[name]["pct_right_by_answer"], ls, color=c, lw=lw, label=name, marker="o", ms=3)
        sc = np.sort([np.mean(s) for s in GROUPS[name] if len(s) >= 3]) * 100
        ax2.plot(sc, np.arange(1, len(sc) + 1) / len(sc) * 100, ls, color=c, lw=lw, label=name)
    ax1.set(title="Learning curve", xlabel="Answer number", ylabel="% right", ylim=(0, 100)); ax1.grid(alpha=.3)
    ax2.set(title="How scores spread across students", xlabel="Student's % right", ylabel="% of students at or below"); ax2.grid(alpha=.3)
    ax1.legend(fontsize=8, loc="lower right")
    fig.suptitle("Point 10 - fake learners vs real ASSISTments students", fontsize=11)
    fig.tight_layout(); fig.savefig("realism_chart.png", dpi=150)
except ImportError:
    print("(matplotlib not installed - no chart; install it with: py -m pip install matplotlib)")

# plain-English summary
r = res["real students"]
print(f"Real students: {r['students']:,} student-skill pairs, {r['answers']:,} answers (the 20% Test A kept aside)\n")
print(pd.DataFrame(summary).to_string(index=False))
print("\nLearning curve (% right on answer 1..10):")
print(pd.DataFrame(rows).to_string(index=False))
print("\nGaps vs real students (percentage points; KS 0 = same spread, 1 = completely different):")
print(json.dumps(gaps, indent=2))
print("\n" + res["note"])
print("\nSaved: realism_results.json, realism_learning_curve.csv, realism_summary.csv, realism_chart.png")
