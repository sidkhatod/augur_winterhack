# Layer 4: how the early-warning engine works

Code: `backend/insights/bayes.py` (model), `feedback.py` (learning from counsellors), `nightly.py` (job),
`rules.yaml` (safety-net rules). Calibration: `scripts/calibrate_insights.py`, results in `insights-calibration.txt`.

## Inputs
- Daily check-in numbers: mood, sleep, stress, time with people, and (optional) energy, motivation, academic load.
- Text labels from journal entries and chat messages (Layer 1): emotions with intensity, CBT thinking
  patterns, topics, risk language. These become three daily series: negative-emotion intensity,
  thinking-pattern load and hopelessness. A day with no text is **missing**, not zero.
- Check-in attendance itself.

## Per student, per signal (28-day window)
1. **Personal baseline with shrinkage.** The student's usual level and day-to-day spread come from days
   7-27, pulled towards this campus's cohort when the student has little history (normal-normal model
   for the mean, pooled variance). New students start from the cohort instead of from nothing.
2. **Shift.** The posterior probability that this week is worse than their own baseline by at least half
   of their own day-to-day SD. The threshold is relative to the person, not a fixed cut on a 1-10 scale.
3. **Autocorrelation.** A bad day tends to follow a bad day, so consecutive days are not independent
   evidence. The lag-1 autocorrelation (shrunk towards 0.4) shrinks the effective sample size. Without
   this the model was badly overconfident in calibration.
4. **Change-point.** A Bayesian single change-point in the mean gives the day a decline most likely began
   ("started around 10 Dec"). If a decline began before this week, it would leak into the baseline and hide
   itself, so the engine then compares the days since the change against the days before it.
5. **Missed check-ins are evidence.** Check-in rate this week vs before, as Beta posteriors. A student who
   goes quiet scores higher, and their confidence drops to "low" (less data, wider interval).

## One score
`risk = sigmoid(b0 + sum_i w_i * P_i)` where `P_i` is the probability that signal i really worsened.
- **Score 0-100** with an **80% interval** (Monte Carlo over the posteriors) and a **confidence** level
  (from how much data there is).
- **Plain-language reasons**, strongest first, each with the numbers: "Mood this week is lower than their
  own usual (5.3 vs 6.6; 97% probability of a real worsening); began around 10 Dec".
- **Tiers from target false-alarm rates**, not guesses: watch 53 (10% of stable students),
  elevated 72 (4%), high 88 (1%).
- `rules.yaml` stays as a readable safety net (for example, an already-flagged student who goes silent,
  when there is too little data to score). The higher tier wins.

## Learning from counsellors
Every flag stores the feature vector behind it. When a counsellor closes it ("concern confirmed",
"already in care" = 1, "not a concern" = 0), that is a label. Nightly, the weights are refit per campus by
MAP logistic regression with a Gaussian prior centred on the starting weights, so a few labels nudge them
instead of overturning them. Fitted weights are used only after 10+ labels of both kinds.
Known bias: only flagged students get labels, so this learns precision, not missed cases. The fix is a
monthly counsellor review of a small random sample of unflagged students.

## Evidence (simulated, see `insights-calibration.txt`)
There are no real labelled outcomes yet, so the cut-offs and the comparison come from simulated students:
28 days, a shared latent wellbeing factor (AR(1)) driving correlated signals, rounding like the real form,
15% missed days, text on ~30% of days; declines of 0.5/1.0/1.5 SD starting 3/7/14 days ago.

At the old rule engine's own false-alarm rate (2.5%), the new engine catches **59% vs 22%** of 1 SD
declines that began a week ago, and **74% vs 33%** of 1.5 SD declines. Very recent declines (3 days) stay
hard for both: there are only two or three data points.

## Honest limits
- Simulation is not validation. Real sensitivity needs real outcomes, which the feedback loop collects.
- Starting weights are judgement calls (low mood, hopelessness and withdrawal weigh most), stated in code.
- One change-point per signal; recurring patterns (e.g. every exam week) are not modelled yet.
- Next: a hierarchical model across students, a proper online change-point model (BOCPD), and a learned
  model once counsellor outcomes exist.
