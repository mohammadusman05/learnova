"""Point 9 — Test B: does Learnova's mastery spot learners who truly know a concept?

Pretend learners whose true knowledge we control, run through Learnova's own setup:
  - the 8 concepts of the L01 knowledge graph
  - Study quizzes of 3 four-option MCQs (up to 6 quizzes = 18 questions per concept)
  - Learnova's BKT (new rule, Mastered >= 95%) vs the old rule (Mastered >= 75%)
Each learner's TRUE learning speed and slip rate are drawn from settings measured on real
students in Test A. Starting knowledge is drawn from 0–30%, because Learnova concepts are new
to the learner (ASSISTments students practise after being taught in class, so they start ~70%).
Guess = 25% because Learnova's quizzes have 4 options.
15% of learners are "never-learners" (pure guessers) to test lucky-guess protection.
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); os.chdir(os.path.dirname(os.path.abspath(__file__)))
if not os.path.exists("measured_settings_per_skill.csv"):
    sys.exit("Missing measured_settings_per_skill.csv - run test_a_real_students.py first (see README.md).")

import json
import numpy as np, pandas as pd
from learnova_mastery import bkt_update, old_quiz_update, js_round

RNG = np.random.default_rng(7)
CONCEPTS = ["Tokens", "Context Window", "Next-Token Prediction", "Feedforward Networks",
            "Convolution", "Recurrence", "Attention Mechanism", "Transformer Architecture"]
N_LEARNERS, QUIZZES, Q_PER_QUIZ, GUESS = 500, 6, 3, 0.25
NEW_MASTERED, OLD_MASTERED = 95, 75
measured = pd.read_csv("measured_settings_per_skill.csv")   # from Test A (real students)

runs = []
for learner in range(N_LEARNERS):
    for concept in CONCEPTS:
        never = RNG.random() < 0.15
        row = measured.iloc[RNG.integers(len(measured))]
        start, learn, slip = (0.0, 0.0, float(row.slip)) if never else (float(RNG.uniform(0, 0.3)), float(row.learn), float(row.slip))
        knows = RNG.random() < start
        m_new, m_old = 0, 0
        first_new = first_old = None          # (question number, truly knew at that moment?)
        knew_from = 0 if knows else None      # question number from which the learner truly knows
        q = 0
        for quiz in range(QUIZZES):
            answers = []
            for _ in range(Q_PER_QUIZ):
                right = RNG.random() < ((1 - slip) if knows else GUESS)
                answers.append(int(right))
                q += 1
                m_new = bkt_update(m_new, bool(right))           # Learnova BKT: after every answer
                if first_new is None and m_new >= NEW_MASTERED: first_new = (q, knows)
                if not knows and RNG.random() < learn:            # true learning happens after practice
                    knows = True; knew_from = q
            m_old = old_quiz_update(m_old, js_round(sum(answers) / 3 * 100))   # old rule: after each quiz
            if first_old is None and m_old >= OLD_MASTERED: first_old = (q, knows)
        runs.append(dict(never=never, knew_from=knew_from, knows_end=knows,
                         first_new=first_new, first_old=first_old,
                         end_new=m_new >= NEW_MASTERED, end_old=m_old >= OLD_MASTERED))

df = pd.DataFrame(runs)
def summary(col_first, col_end):
    declared = df[df[col_first].notna()]
    correct = declared[col_first].map(lambda x: x[1]).mean()
    never = df[df.never]
    wrongly_never = never[col_first].notna().mean()
    knowers = df[df.knew_from.notna()]
    delays = [(r[col_first][0] - r.knew_from) for _, r in knowers.iterrows() if r[col_first] is not None and r[col_first][1]]
    missed = knowers[col_first].isna().mean()
    end_agree = (df[col_end] == df.knows_end).mean()
    return {
        "Mastered_declarations": int(len(declared)),
        "correct_when_says_Mastered": round(float(correct), 3),
        "never_learners_wrongly_Mastered": round(float(wrongly_never), 3),
        "true_knowers_never_marked_Mastered_in_18_questions": round(float(missed), 3),
        "avg_questions_after_truly_knowing_until_Mastered": round(float(np.mean(delays)), 1),
        "agrees_with_truth_after_18_questions": round(float(end_agree), 3),
    }
res = {
    "setup": {"learners": N_LEARNERS, "concepts": CONCEPTS, "runs": int(len(df)), "never_learner_runs": int(df.never.sum()),
              "questions_per_concept": QUIZZES * Q_PER_QUIZ, "true_settings": "learn/slip sampled from Test A real-student measurements; start 0-30% (new concepts); guess 25%"},
    "learnova_bkt_95": summary("first_new", "end_new"),
    "old_rule_75": summary("first_old", "end_old"),
}
json.dump(res, open("results_b.json", "w"), indent=2)
print(json.dumps(res, indent=2))
