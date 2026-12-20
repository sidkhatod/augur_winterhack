"""Layer 4, v2: a probabilistic early-warning model. Pure Python (no numpy) to keep Lambda small.

Per student, per signal, over the last 28 days:
  1. Personal baseline with shrinkage. The student's usual level and day-to-day variability are
     estimated from days 7-27, pulled towards the cohort when the student has little data
     (normal-normal model for the mean, a scaled-inverse-chi-square-style pooling for the variance).
  2. Shift. P(this week is worse than the student's own baseline by at least DELTA of their own SDs).
     The threshold is relative to the person, not a fixed cut-off on the 1-10 scale.
  3. Change-point. Bayesian single change-point in the mean (uniform prior over the location,
     conjugate normal segment means): gives P(a real change) and the day it most likely began.
  4. Missed check-ins are modelled, not skipped: check-in rate this week vs baseline is a signal
     (Beta-Binomial), and fewer observations widen every interval automatically.
  5. Text: journal/chat labels become daily series (negative-emotion intensity, CBT distortion load,
     hopelessness), analysed exactly like the check-in numbers. Risk language is its own feature.

Everything is combined in a logistic model: risk = sigmoid(b0 + sum w_i * P_i), where P_i is the
posterior probability that signal i really worsened. Monte Carlo draws from the posteriors give the
80% interval. The change-point gives the likely start date for explanations; in calibration it was too
noisy to help as evidence, so it does not add to the score. The weights start from
documented priors (WEIGHTS_PRIOR) and are refit per institution from counsellor outcomes
(see feedback.py) once enough labels exist.
"""
from __future__ import annotations

import math
import random
from datetime import date, timedelta
from statistics import mean, median, pstdev

WINDOW_DAYS = 28
RECENT_DAYS = 7
DELTA = 0.5          # meaningful change = half of the student's own day-to-day SD
KAPPA0 = 2.0         # prior strength (in days) of the cohort mean on a student's baseline mean
NU0 = 4.0            # prior strength (in days) of the cohort SD on a student's SD
DRAWS = 400

# direction: +1 means "higher is worse", -1 means "lower is worse"
CHECKIN_SIGNALS = {"mood": -1, "sleep_hours": -1, "social_contact": -1, "stress": +1,
                   "energy": -1, "motivation": -1, "academic_load": +1}
TEXT_SIGNALS = {"neg_affect": +1, "distortion_load": +1, "hopelessness": +1}
SIGNALS = {**CHECKIN_SIGNALS, **TEXT_SIGNALS}

NEGATIVE = {"sadness", "anxiety", "anger", "loneliness", "hopelessness", "guilt", "shame",
            "frustration", "overwhelm", "numbness"}

# Used only when the cohort is too small to estimate its own priors: (mean, within-student SD)
DEFAULT_PRIORS = {"mood": (6.5, 1.2), "sleep_hours": (7.0, 0.8), "social_contact": (2.0, 0.7),
                  "stress": (5.0, 1.3), "energy": (6.0, 1.2), "motivation": (6.0, 1.2),
                  "academic_load": (6.0, 1.3), "neg_affect": (1.0, 1.4), "distortion_load": (0.3, 0.6),
                  "hopelessness": (0.05, 0.25)}

FEATURES = list(SIGNALS) + ["engagement_drop", "risk_language"]

# Prior weights (log-odds per unit of feature). Set by judgement from the clinical literature on
# warning signs (low mood, hopelessness and withdrawal weigh most; academic load least), then
# calibrated on simulated cohorts (scripts/calibrate_insights.py) and refit from counsellor labels.
WEIGHTS_PRIOR = {"bias": -4.6,
                 "mood": 1.9, "sleep_hours": 1.0, "social_contact": 1.2, "stress": 0.7, "energy": 0.6,
                 "motivation": 0.8, "academic_load": 0.3, "neg_affect": 1.0, "distortion_load": 0.5,
                 "hopelessness": 1.7, "engagement_drop": 1.0, "risk_language": 2.5}

TIERS_ORDER = ["none", "watch", "elevated", "high"]
TIER_CUTOFFS = [("high", 88.0), ("elevated", 72.0), ("watch", 53.0)]  # false-alarm 1% / 4% / 10% (calibrate_insights.py)

LABELS = {"mood": "Mood", "sleep_hours": "Sleep", "social_contact": "Time with people", "stress": "Stress",
          "energy": "Energy", "motivation": "Motivation", "academic_load": "Academic load",
          "neg_affect": "Negative emotion in their writing", "distortion_load": "Unhelpful thinking patterns",
          "hopelessness": "Hopelessness in their writing"}


def _phi(z: float) -> float:
    return 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))


def _sigmoid(z: float) -> float:
    return 1.0 / (1.0 + math.exp(-max(-30.0, min(30.0, z))))


# ---------------- turning rows into daily series ----------------

def _text_values(row: dict) -> dict | None:
    feats = [f for f in [row.get("journal_features")] + list(row.get("chat_features") or []) if f]
    if not feats:
        return None  # no text that day = missing, NOT zero
    emotions = set().union(*[set(f.get("emotions", [])) for f in feats])
    neg = [int(f.get("intensity", 1)) for f in feats if NEGATIVE & set(f.get("emotions", []))]
    return {"neg_affect": float(max(neg)) if neg else 0.0,
            "distortion_load": float(max(len(f.get("distortions", [])) for f in feats)),
            "hopelessness": 1.0 if "hopelessness" in emotions else 0.0,
            "risk_language": any(f.get("risk_language") for f in feats)}


def daily_series(rows: list[dict]) -> dict[str, list[tuple[str, float]]]:
    out: dict[str, list[tuple[str, float]]] = {s: [] for s in SIGNALS}
    for r in sorted(rows, key=lambda r: r["date"]):
        for s in CHECKIN_SIGNALS:
            if r.get(s) is not None:
                out[s].append((r["date"], float(r[s])))
        tv = _text_values(r)
        if tv:
            for s in TEXT_SIGNALS:
                out[s].append((r["date"], tv[s]))
    return out


def cohort_priors(rows_by_student: dict[str, list[dict]]) -> dict[str, tuple[float, float]]:
    """Cohort mean and typical WITHIN-student SD per signal. Falls back to defaults when thin."""
    priors = {}
    for s in SIGNALS:
        means, sds = [], []
        for rows in rows_by_student.values():
            vals = [v for _, v in daily_series(rows)[s]]
            if len(vals) >= 5:
                means.append(mean(vals))
                sds.append(pstdev(vals))
        if len(means) >= 5:
            _, ds = DEFAULT_PRIORS[s]
            priors[s] = (median(means), max(median(sds), 0.25 * ds))
        else:
            priors[s] = DEFAULT_PRIORS[s]
    return priors


# ---------------- per-signal analysis ----------------

RHO_PRIOR, RHO_STRENGTH = 0.4, 10.0   # day-to-day autocorrelation: a bad day tends to follow a bad day


def lag1_autocorr(series: list[tuple[str, float]]) -> float:
    """Lag-1 autocorrelation over consecutive calendar days, shrunk towards RHO_PRIOR.
    Autocorrelated days carry less independent evidence; ignoring this makes the model overconfident."""
    vals = dict(series)
    if len(vals) < 3:
        return RHO_PRIOR
    m = mean(vals.values())
    var = sum((v - m) ** 2 for v in vals.values()) / len(vals)
    pairs = [(v, vals[(date.fromisoformat(d) + timedelta(days=1)).isoformat()]) for d, v in vals.items()
             if (date.fromisoformat(d) + timedelta(days=1)).isoformat() in vals]
    r = (sum((a - m) * (b - m) for a, b in pairs) / len(pairs) / var) if pairs and var > 0 else RHO_PRIOR
    rho = (len(pairs) * r + RHO_STRENGTH * RHO_PRIOR) / (len(pairs) + RHO_STRENGTH)
    return max(0.0, min(0.8, rho))


def shift_posterior(recent: list[float], baseline: list[float], prior: tuple[float, float], direction: int,
                    rho: float = RHO_PRIOR) -> dict:
    """Standardised worsening d = direction * (recent mean - baseline mean) / sigma, as a normal
    posterior (mean, sd), plus P(d > DELTA). sigma pools the student's spread with the cohort's."""
    mu0, sd0 = prior
    nb, nr = len(baseline), len(recent)
    if nr == 0:
        return {"n_recent": 0, "n_baseline": nb, "p_worse": None}
    ss = sum((x - mean(baseline)) ** 2 for x in baseline) if nb else 0.0
    ss += sum((x - mean(recent)) ** 2 for x in recent)
    df = NU0 + max(nb - 1, 0) + max(nr - 1, 0)
    sigma = math.sqrt((NU0 * sd0 ** 2 + ss) / df)
    m_base = (KAPPA0 * mu0 + nb * (mean(baseline) if nb else 0.0)) / (KAPPA0 + nb)
    d_hat = direction * (mean(recent) - m_base) / sigma
    se = math.sqrt(1.0 / (KAPPA0 + nb) + 1.0 / nr)
    se *= math.sqrt(df / (df - 2)) if df > 2 else 2.0   # t-like inflation for an estimated sigma
    se *= math.sqrt((1 + rho) / (1 - rho))               # effective sample size under autocorrelation
    return {"n_recent": nr, "n_baseline": nb, "baseline_mean": round(m_base, 2),
            "recent_mean": round(mean(recent), 2), "sigma": round(sigma, 3),
            "effect": round(d_hat, 2), "effect_sd": round(se, 2), "autocorr": round(rho, 2),
            "p_worse": round(1.0 - _phi((DELTA - d_hat) / se), 3)}


def _segment_logml(xs: list[float], mu0: float, sigma: float, kappa: float = 1.0) -> float:
    n = len(xs)
    m = mean(xs)
    ss = sum((x - m) ** 2 for x in xs)
    return (-0.5 * n * math.log(2 * math.pi * sigma ** 2) - ss / (2 * sigma ** 2)
            + 0.5 * math.log(kappa / (kappa + n)) - (kappa * n / (kappa + n)) * (m - mu0) ** 2 / (2 * sigma ** 2))


def change_point(series: list[tuple[str, float]], sigma: float, direction: int, today: date) -> dict:
    """Single change-point in the mean. Prior: 50% no change, 50% spread uniformly over locations
    with at least 3 observations on each side. Returns P(a worsening change of >= DELTA sigma
    that began within the last 14 days) and the most likely start date."""
    if len(series) < 8 or sigma <= 0:
        return {"p_change": None}
    xs = [v for _, v in series]
    mu0 = mean(xs)
    log_none = _segment_logml(xs, mu0, sigma) + math.log(0.5)
    cands = list(range(3, len(xs) - 2))
    logs = [_segment_logml(xs[:k], mu0, sigma) + _segment_logml(xs[k:], mu0, sigma) + math.log(0.5 / len(cands))
            for k in cands]
    top = max([log_none] + logs)
    w_none = math.exp(log_none - top)
    ws = [math.exp(v - top) for v in logs]
    z = w_none + sum(ws)
    p_worse_recent, best_k, best_w = 0.0, None, -1.0
    for k, w in zip(cands, ws):
        start = date.fromisoformat(series[k][0])
        worse = direction * (mean(xs[k:]) - mean(xs[:k])) / sigma >= DELTA
        if worse and (today - start).days <= 14:
            p_worse_recent += w / z
            if w > best_w:
                best_k, best_w = k, w
    return {"p_change": round(1 - w_none / z, 3), "p_worse_change": round(p_worse_recent, 3),
            "since": series[best_k][0] if best_k is not None else None}


def engagement(rows: list[dict], today: date, first_day: date) -> dict:
    """Check-in rate this week vs before, as Beta posteriors. Missing days are evidence."""
    days = {r["date"] for r in rows}
    start = max(first_day, today - timedelta(days=WINDOW_DAYS - 1))
    recent_days = [today - timedelta(days=i) for i in range(RECENT_DAYS)]
    base_days = [start + timedelta(days=i) for i in range((today - start).days - RECENT_DAYS + 1)]
    kr = sum(d.isoformat() in days for d in recent_days)
    kb = sum(d.isoformat() in days for d in base_days)
    last = max(days) if days else None
    return {"recent": kr, "recent_days": len(recent_days), "baseline": kb, "baseline_days": len(base_days),
            "days_since_checkin": (today - date.fromisoformat(last)).days if last else None}


# ---------------- the combined score ----------------

def analyse(rows: list[dict], today: date, priors: dict, weights: dict | None = None,
            first_day: date | None = None, seed: int = 0) -> dict:
    weights = weights or WEIGHTS_PRIOR
    rows = [r for r in rows if (today - date.fromisoformat(r["date"])).days < WINDOW_DAYS]
    series = daily_series(rows)
    first_day = first_day or (min(date.fromisoformat(r["date"]) for r in rows) if rows else today)

    signals: dict[str, dict] = {}
    for s, direction in SIGNALS.items():
        recent = [v for d, v in series[s] if (today - date.fromisoformat(d)).days < RECENT_DAYS]
        base = [v for d, v in series[s] if (today - date.fromisoformat(d)).days >= RECENT_DAYS]
        rho = lag1_autocorr(series[s])
        post = shift_posterior(recent, base, priors[s], direction, rho)
        if post.get("p_worse") is not None:
            cp = change_point(series[s], post["sigma"], direction, today)
            # A decline that began before this week leaks into the baseline and hides itself.
            # If a worsening change-point is likely, compare against the days before it instead.
            if (cp.get("p_worse_change") or 0) >= 0.6 and cp.get("since"):
                start = date.fromisoformat(cp["since"])
                pre = [v for d, v in series[s] if date.fromisoformat(d) < start]
                post_cp = [v for d, v in series[s] if date.fromisoformat(d) >= start
                           and (today - date.fromisoformat(d)).days < 14]
                if len(pre) >= 4 and len(post_cp) >= 3 and (today - start).days >= RECENT_DAYS:
                    alt = shift_posterior(post_cp, pre, priors[s], direction, rho)
                    if alt["p_worse"] > post["p_worse"]:
                        post = {**alt, "compared": "before vs since the change"}
            post.update(cp)
        signals[s] = post

    eng = engagement(rows, today, first_day)
    risk_days = sum(1 for r in rows if (today - date.fromisoformat(r["date"])).days < 14
                    and (_text_values(r) or {}).get("risk_language"))

    rng = random.Random(seed)
    scores, feature_means = [], {f: 0.0 for f in FEATURES}
    for _ in range(DRAWS):
        x = {}
        for s, post in signals.items():
            if post.get("p_worse") is None:
                x[s] = 0.0
                continue
            x[s] = 1.0 if rng.gauss(post["effect"], post["effect_sd"]) > DELTA else 0.0
        if eng["baseline_days"] >= 5:
            rb = rng.betavariate(1 + eng["baseline"], 1 + eng["baseline_days"] - eng["baseline"])
            rr = rng.betavariate(1 + eng["recent"], 1 + eng["recent_days"] - eng["recent"])
            x["engagement_drop"] = 1.0 if rr < rb - 0.25 else 0.0
        else:
            x["engagement_drop"] = 0.0
        x["risk_language"] = min(risk_days, 2) / 2.0
        z = weights["bias"] + sum(weights[f] * x[f] for f in FEATURES)
        scores.append(100.0 * _sigmoid(z))
        for f in FEATURES:
            feature_means[f] += x[f] / DRAWS

    # Point score: the logistic model applied to each feature's posterior probability of worsening.
    # Interval: the spread of the score across posterior draws (each signal worsened or not).
    scores.sort()
    score = 100.0 * _sigmoid(weights["bias"] + sum(weights[f] * feature_means[f] for f in FEATURES))
    lo = min(score, scores[int(0.1 * DRAWS)])
    hi = max(score, scores[int(0.9 * DRAWS) - 1])

    n_recent = eng["recent"]
    n_base = eng["baseline"]
    confidence = "high" if n_recent >= 5 and n_base >= 10 else ("low" if n_recent < 3 or n_base < 5 else "medium")
    if eng["days_since_checkin"] is not None and eng["days_since_checkin"] >= 4:
        confidence = "low"

    contributions = {f: round(weights[f] * feature_means[f], 3) for f in FEATURES}
    return {
        "model": "bayes-v2",
        "score": round(score, 1),
        "interval_80": [round(lo, 1), round(hi, 1)],
        "confidence": confidence,
        "tier": score_tier(score),
        "features": {f: round(v, 3) for f, v in feature_means.items()},
        "contributions": contributions,
        "signals": signals,
        "engagement": eng,
        "risk_language_days_14": risk_days,
        "drivers": drivers(signals, eng, risk_days, contributions),
    }


def score_tier(score: float) -> str:
    for tier, cut in TIER_CUTOFFS:
        if score >= cut:
            return tier
    return "none"


def _fmt_date(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.day} {d.strftime('%b')}"


def drivers(signals: dict, eng: dict, risk_days: int, contributions: dict, top: int = 4) -> list[str]:
    """Plain-language reasons, strongest first. Only features that actually moved the score."""
    out = []
    for f, c in sorted(contributions.items(), key=lambda kv: -kv[1]):
        if c < 0.15 or len(out) >= top:
            continue
        if f in SIGNALS:
            p = signals[f]
            word = "higher" if SIGNALS[f] > 0 else "lower"
            line = (f"{LABELS[f]} this week is {word} than their own usual "
                    f"({p['recent_mean']:.1f} vs {p['baseline_mean']:.1f}; {round(100 * p['p_worse'])}% probability of a real worsening)")
            if p.get("since") and (p.get("p_worse_change") or 0) >= 0.5:
                line += f"; the change most likely began around {_fmt_date(p['since'])}"
            out.append(line)
        elif f == "engagement_drop":
            out.append(f"Check-ins dropped: {eng['recent']} of the last {eng['recent_days']} days, "
                       f"vs {eng['baseline']} of {eng['baseline_days']} days before")
        elif f == "risk_language":
            out.append(f"Language about death or self-harm on {risk_days} day(s) in the last two weeks")
    return out
