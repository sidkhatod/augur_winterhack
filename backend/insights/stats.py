"""Mann-Kendall trend test and Mann-Whitney U test in pure Python.

No numpy/scipy: keeps the Lambda package small. Both use the normal approximation with tie
correction, which is standard for these tests; with fewer than ~5 points we refuse to answer.
"""
from __future__ import annotations

import math
from collections import Counter
from statistics import median


def _norm_cdf(z: float) -> float:
    return 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))


def _sign(x: float) -> int:
    return (x > 0) - (x < 0)


def mann_kendall(values: list[float], alpha: float = 0.05) -> dict:
    """Original Mann-Kendall test. Returns trend ('increasing'|'decreasing'|'no trend'),
    two-sided p, Kendall's tau and Sen's slope (units per step)."""
    n = len(values)
    if n < 5:
        return {"trend": "insufficient data", "p": None, "tau": None, "slope": None, "n": n}
    s = sum(_sign(values[j] - values[i]) for i in range(n - 1) for j in range(i + 1, n))
    ties = Counter(values).values()
    var_s = (n * (n - 1) * (2 * n + 5) - sum(t * (t - 1) * (2 * t + 5) for t in ties)) / 18.0
    if var_s <= 0:
        z = 0.0
    elif s > 0:
        z = (s - 1) / math.sqrt(var_s)
    elif s < 0:
        z = (s + 1) / math.sqrt(var_s)
    else:
        z = 0.0
    p = 2 * (1 - _norm_cdf(abs(z)))
    tau = s / (0.5 * n * (n - 1))
    slopes = [(values[j] - values[i]) / (j - i) for i in range(n - 1) for j in range(i + 1, n)]
    trend = "no trend"
    if p < alpha:
        trend = "increasing" if z > 0 else "decreasing"
    return {"trend": trend, "p": round(p, 4), "tau": round(tau, 3), "slope": round(median(slopes), 3), "n": n}


def mann_whitney_less(recent: list[float], baseline: list[float]) -> float | None:
    """One-sided p-value that `recent` tends to be LOWER than `baseline`."""
    n1, n2 = len(recent), len(baseline)
    if n1 < 3 or n2 < 3:
        return None
    combined = sorted([(v, 0) for v in recent] + [(v, 1) for v in baseline])
    ranks: list[float] = [0.0] * len(combined)
    i = 0
    tie_term = 0.0
    while i < len(combined):
        j = i
        while j + 1 < len(combined) and combined[j + 1][0] == combined[i][0]:
            j += 1
        avg = (i + j) / 2 + 1
        for k in range(i, j + 1):
            ranks[k] = avg
        t = j - i + 1
        tie_term += t ** 3 - t
        i = j + 1
    r1 = sum(r for r, (_, g) in zip(ranks, combined) if g == 0)
    u1 = r1 - n1 * (n1 + 1) / 2
    mu = n1 * n2 / 2
    n = n1 + n2
    sigma = math.sqrt(n1 * n2 / 12 * ((n + 1) - tie_term / (n * (n - 1))))
    if sigma == 0:
        return 1.0
    z = (u1 - mu + 0.5) / sigma  # continuity correction toward the null
    return round(_norm_cdf(z), 4)
