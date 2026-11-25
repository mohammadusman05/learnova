"""Exact Python ports of Learnova's mastery rules, used by the point 9 tests.

new_rule  = BKT as in src/utils.js (bktUpdate): whole-% storage, 0 = "no answers yet",
            certainty capped at 99% inside the formula.
old_rule  = the rule Learnova used before point 8 (LearnScreen.jsx): mastery is updated once
            per 3-question quiz; first quiz sets mastery to the quiz score, later quizzes
            average old mastery with the quiz score.
"""
from dataclasses import dataclass, field

@dataclass
class BKTSettings:
    start: float = 0.10
    learn: float = 0.10
    slip: float = 0.10
    guess: float = 0.25

LEARNOVA = BKTSettings()


def bkt_update(mastery_pct: int, correct: bool, s: BKTSettings = LEARNOVA) -> int:
    p = min(mastery_pct / 100, 0.99) if mastery_pct > 0 else s.start
    if correct:
        known = p * (1 - s.slip) / (p * (1 - s.slip) + (1 - p) * s.guess)
    else:
        known = p * s.slip / (p * s.slip + (1 - p) * (1 - s.guess))
    return js_round((known + (1 - known) * s.learn) * 100)   # JS Math.round (halves round up)


def bkt_predict(mastery_pct: int, s: BKTSettings = LEARNOVA) -> float:
    """Chance the next answer is right, given current mastery."""
    p = min(mastery_pct / 100, 0.99) if mastery_pct > 0 else s.start
    return p * (1 - s.slip) + (1 - p) * s.guess


def old_quiz_update(mastery_pct: int, quiz_pct: int) -> int:
    # JS: old===0 ? pct : Math.round((old+pct)/2)   (Math.round rounds .5 up)
    if mastery_pct == 0:
        return quiz_pct
    return int((mastery_pct + quiz_pct) / 2 + 0.5)


def js_round(x: float) -> int:
    return int(x + 0.5)
