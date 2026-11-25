"""Measure BKT's four settings from real answers (maximum likelihood), one skill at a time.
Same model as Learnova's BKT: start (prior), learn, guess, slip; no forgetting."""
import numpy as np
from scipy.optimize import minimize
from learnova_mastery import BKTSettings

def _pad(seqs, cap=200):
    T = min(max(len(s) for s in seqs), cap)
    Y = np.zeros((T, len(seqs))); M = np.zeros((T, len(seqs)))
    for j, s in enumerate(seqs):
        s = s[:cap]; Y[:len(s), j] = s; M[:len(s), j] = 1
    return Y, M

def _neg_loglik(theta, Y, M):
    prior, learn, guess, slip = theta
    p = np.full(Y.shape[1], prior); ll = 0.0
    for t in range(Y.shape[0]):
        y, m = Y[t], M[t]
        pc = np.clip(p * (1 - slip) + (1 - p) * guess, 1e-9, 1 - 1e-9)
        ll += np.sum(m * (y * np.log(pc) + (1 - y) * np.log(1 - pc)))
        post = np.where(y == 1, p * (1 - slip) / pc, p * slip / (1 - pc))
        nxt = post + (1 - post) * learn
        p = np.where(m == 1, nxt, p)
    return -ll

BOUNDS = [(0.001, 0.999), (0.001, 0.999), (0.001, 0.5), (0.001, 0.5)]  # prior, learn, guess, slip

def fit_skill(seqs, starts=((0.3, 0.1, 0.2, 0.1), (0.6, 0.2, 0.25, 0.08), (0.1, 0.05, 0.15, 0.15))):
    Y, M = _pad(seqs)
    best = None
    for x0 in starts:
        r = minimize(_neg_loglik, x0, args=(Y, M), method="L-BFGS-B", bounds=BOUNDS)
        if best is None or r.fun < best.fun: best = r
    prior, learn, guess, slip = best.x
    return BKTSettings(start=float(prior), learn=float(learn), guess=float(guess), slip=float(slip))
