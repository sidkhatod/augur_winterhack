"""Feedback loop: refit the score's weights from counsellor outcomes, per institution.

Every trend flag stores the feature vector that produced it. When a counsellor closes a flag with
an outcome, that becomes a label: confirmed / already_in_care = 1 (a real concern), not_a_concern = 0.

The fit is MAP logistic regression with a Gaussian prior centred on WEIGHTS_PRIOR, so a handful of
labels nudges the weights instead of overturning them, and the prior wins until data says otherwise.
We only use the fitted weights once MIN_LABELS labels exist with both classes present.

Known bias, stated plainly: only flagged students get labels, so the model learns which flags were
real (precision), not which students were missed (recall). The fix is to have counsellors review a
small random sample of unflagged students each month; their outcomes enter the same way.
"""
from __future__ import annotations

import math

from .bayes import FEATURES, WEIGHTS_PRIOR, _sigmoid

POSITIVE = {"confirmed", "already_in_care"}
NEGATIVE = {"not_a_concern"}
MIN_LABELS = 10
PRIOR_PRECISION = 1.0   # 1 / prior variance of each weight around its prior value


def labelled_examples(flags: list[dict]) -> list[tuple[dict, int]]:
    out = []
    for f in flags:
        feats = (f.get("score") or {}).get("features")
        if f.get("kind") != "trend" or not feats or f.get("outcome") not in POSITIVE | NEGATIVE:
            continue
        out.append(({k: float(feats.get(k, 0.0)) for k in FEATURES}, 1 if f["outcome"] in POSITIVE else 0))
    return out


def fit(examples: list[tuple[dict, int]], prior: dict | None = None, iters: int = 2000, lr: float = 0.5) -> dict:
    prior = prior or WEIGHTS_PRIOR
    keys = ["bias"] + FEATURES
    w = {k: float(prior[k]) for k in keys}
    n = max(len(examples), 1)
    for _ in range(iters):
        grad = {k: PRIOR_PRECISION * (w[k] - prior[k]) for k in keys}
        for x, y in examples:
            p = _sigmoid(w["bias"] + sum(w[f] * x[f] for f in FEATURES))
            err = p - y
            grad["bias"] += err
            for f in FEATURES:
                grad[f] += err * x[f]
        for k in keys:
            w[k] -= lr * grad[k] / n
    return {k: round(v, 4) for k, v in w.items()}


def weights_for(flags: list[dict]) -> tuple[dict, dict]:
    """Returns (weights, model_info). Prior weights until there are enough labels."""
    ex = labelled_examples(flags)
    pos = sum(y for _, y in ex)
    info = {"labels": len(ex), "positive": pos, "negative": len(ex) - pos}
    if len(ex) < MIN_LABELS or pos == 0 or pos == len(ex):
        return dict(WEIGHTS_PRIOR), {**info, "weights": "prior",
                                     "note": f"needs {MIN_LABELS}+ counsellor outcomes with both kinds to refit"}
    w = fit(ex)
    def p(x):
        return _sigmoid(w["bias"] + sum(w[f] * x[f] for f in FEATURES))

    loss = -sum(math.log(max(1e-9, p(x) if y else 1 - p(x))) for x, y in ex) / len(ex)
    return w, {**info, "weights": "fitted", "train_log_loss": round(loss, 3)}
