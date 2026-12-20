"""Synthetic demo cohort (clearly fictional). Pure function so tests can check the personas.

Three personas are designed to trip specific rules:
  Aarav  - sleep and social contact slide for ~2 weeks       -> withdrawal_and_poor_sleep
  Meera  - mood drops sharply this week, hopelessness on 4 days -> low_mood_shift, persistent_hopelessness
  Kabir  - already flagged, then silent for 5 days            -> went_quiet
Everyone else varies normally around a personal baseline.
"""
from __future__ import annotations

import random
from datetime import date, timedelta

INSTITUTION = "demo-campus"
OTHERS = ["Ananya", "Rohan", "Ishita", "Vikram", "Sneha", "Arjun", "Diya", "Kunal", "Priya"]

JOURNAL = {
    "Aarav": ["Skipped the mess again, didn't feel like seeing anyone.",
              "Up till 4 am, couldn't sleep, kept scrolling.",
              "Labs are piling up and I just stayed in my room."],
    "Meera": ["Everything feels pointless after that result.",
              "I don't see how this gets better. Tired of trying.",
              "Couldn't focus at all today, just felt empty."],
    "Kabir": ["Placement prep is exhausting.", "Didn't get shortlisted again."],
}


def _clip(x, lo, hi):
    return max(lo, min(hi, x))


def generate(today: date, seed: int = 7) -> dict:
    rng = random.Random(seed)
    students, rows, flags = [], [], []

    def student(name):
        sid = f"demo-{name.lower()}"
        students.append({"student_id": sid, "institution_id": INSTITUTION, "name": name, "summary": "",
                         "consent": {"companion": True, "trend_analysis": True, "counsellor_flags": True,
                                     "counsellor_excerpts": True, "model_improvement": False},
                         "created_at": (today - timedelta(days=30)).isoformat()})
        return sid

    # Normal students
    for name in OTHERS:
        sid = student(name)
        base_mood, base_sleep = rng.uniform(6, 8), rng.uniform(6.5, 8)
        for d in range(20, -1, -1):
            if rng.random() < 0.15:  # missed days are normal
                continue
            rows.append({"student_id": sid, "date": (today - timedelta(days=d)).isoformat(),
                         "mood": int(_clip(round(rng.gauss(base_mood, 1)), 1, 10)),
                         "sleep_hours": round(_clip(rng.gauss(base_sleep, 0.7), 3, 10), 1),
                         "stress": int(_clip(round(rng.gauss(5, 1.3)), 1, 10)),
                         "social_contact": int(_clip(round(rng.gauss(2, 0.7)), 0, 3))})

    # Aarav: steady for a week, then sleep and social contact slide
    sid = student("Aarav")
    for d in range(20, -1, -1):
        k = max(0, 13 - d)  # 0 until two weeks ago, then rising to 13
        rows.append({"student_id": sid, "date": (today - timedelta(days=d)).isoformat(),
                     "mood": int(_clip(round(rng.gauss(6.5 - 0.12 * k, 0.8)), 1, 10)),
                     "sleep_hours": round(_clip(7.4 - 0.23 * k + rng.gauss(0, 0.3), 3, 10), 1),
                     "stress": int(_clip(round(rng.gauss(6, 1)), 1, 10)),
                     "social_contact": int(_clip(round(3 - 0.22 * k + rng.gauss(0, 0.25)), 0, 3)),
                     **({"journal": JOURNAL["Aarav"][d % 3],
                         "journal_features": {"emotions": ["loneliness", "overwhelm"], "intensity": 3,
                                              "distortions": [], "topics": ["hostel", "academics"],
                                              "risk_language": False}} if d < 6 and d % 2 == 0 else {})})

    # Meera: fine until this week, then a sharp drop with hopelessness
    sid = student("Meera")
    for d in range(20, -1, -1):
        this_week = d < 7
        row = {"student_id": sid, "date": (today - timedelta(days=d)).isoformat(),
               "mood": int(_clip(round(rng.gauss(3.2 if this_week else 7.3, 0.6)), 1, 10)),
               "sleep_hours": round(_clip(rng.gauss(6.4 if this_week else 7.2, 0.5), 3, 10), 1),
               "stress": int(_clip(round(rng.gauss(8 if this_week else 5, 0.8)), 1, 10)),
               "social_contact": int(_clip(round(rng.gauss(1.5 if this_week else 2.2, 0.5)), 0, 3))}
        if this_week and d % 2 == 0:
            row["journal"] = JOURNAL["Meera"][d % 3]
            row["journal_features"] = {"emotions": ["hopelessness", "sadness"], "intensity": 4,
                                       "distortions": ["all_or_nothing", "overgeneralising"],
                                       "topics": ["academics", "future"], "risk_language": False}
        rows.append(row)

    # Kabir: flagged last week, silent for the last 5 days
    sid = student("Kabir")
    for d in range(20, 4, -1):
        rows.append({"student_id": sid, "date": (today - timedelta(days=d)).isoformat(),
                     "mood": int(_clip(round(rng.gauss(4.5 - 0.1 * (20 - d), 0.7)), 1, 10)),
                     "sleep_hours": round(_clip(rng.gauss(5.8, 0.6), 3, 10), 1),
                     "stress": int(_clip(round(rng.gauss(7.5, 0.8)), 1, 10)),
                     "social_contact": int(_clip(round(rng.gauss(1, 0.6)), 0, 3)),
                     **({"journal": JOURNAL["Kabir"][d % 2]} if d in (8, 6) else {})})
    flags.append({"student_id": sid, "student_name": "Kabir", "kind": "trend", "tier": "elevated",
                  "explanations": ["Mood has been trending down and is now low"], "origin": "insights",
                  "evaluated_on": (today - timedelta(days=6)).isoformat()})

    # Tier 2 fields, derived with their own RNG so the Tier 1 values above stay identical.
    extra = random.Random(seed + 1000)
    for r in rows:
        r["energy"] = int(_clip(round(r["mood"] * 0.8 + extra.gauss(1.0, 0.8)), 1, 10))
        r["motivation"] = int(_clip(round(r["mood"] * 0.8 + extra.gauss(0.8, 0.9)), 1, 10))
        r["academic_load"] = int(_clip(round(extra.gauss(6, 1.2)) + (2 if r["stress"] >= 7 else 0), 1, 10))

    # Two students already in a counsellor's care, improving: they fill "My clients" with progress.
    def history(start, end, days=21):
        return [{"date": (today - timedelta(days=d)).isoformat(),
                 "score": round(_clip(start + (end - start) * (days - d) / days + extra.gauss(0, 4), 1, 99), 1),
                 "tier": "none"} for d in range(days, -1, -1)]

    care_notes = {
        "Ishita": ("crisis alert", [("session", "First session. Exam anxiety and panic before vivas. Agreed to try slow breathing daily."),
                                    ("session", "Breathing helping; still avoiding the lab group. Planned one small step: sit with them once."),
                                    ("note", "Sent a check-in message. Replied positively.")]),
        "Rohan": ("referred by Augur", [("session", "Referred after a sleep and withdrawal pattern. Homesick, first year. Started behavioural activation."),
                                        ("note", "Joined the photography club. Sleep back to about 7 hours.")]),
    }
    for s in students:
        if s["name"] in care_notes:
            reason, notes = care_notes[s["name"]]
            s["care"] = {"status": "active", "since": (today - timedelta(days=18)).isoformat(), "counsellor": "demo",
                         "reason": reason, "next_session": (today + timedelta(days=2)).isoformat() + "T16:00",
                         "next_followup": today.isoformat() if s["name"] == "Rohan" else (today + timedelta(days=5)).isoformat(),
                         "notes": [{"ts": (today - timedelta(days=16 - 6 * i)).isoformat() + "T10:00:00+05:30", "by": "demo",
                                    "kind": k, "text": t} for i, (k, t) in enumerate(notes)]}
            s["score_history"] = history(82, 28) if s["name"] == "Ishita" else history(74, 33)
            s["care"]["identified"] = True  # booked a session and chose to share who they are (L3)
            s["care"]["plan"] = ([{"id": "slow-breathing", "title": "Slow breathing", "target": 7, "assigned": today.isoformat()},
                                  {"id": "behavioural-experiment", "title": "Behavioural experiment", "target": 2, "assigned": today.isoformat()}]
                                 if s["name"] == "Ishita" else
                                 [{"id": "behavioural-activation", "title": "Behavioural activation", "target": 3, "assigned": today.isoformat()},
                                  {"id": "wind-down", "title": "Sleep wind-down", "target": 7, "assigned": today.isoformat()}])
            s["exercise_log"] = [{"technique": ("Slow breathing" if s["name"] == "Ishita" else "Sleep wind-down"),
                                  "date": (today - timedelta(days=d)).isoformat()} for d in range(6)]

    # Winter break: some students are staying on campus instead of going home.
    for s in students:
        if s["name"] in ("Aarav", "Kabir", "Vikram", "Sneha", "Diya", "Rohan"):
            s["winter"] = {"staying_back": True, "updated": today.isoformat()}
        hist = s.get("score_history")
        if not hist and s["name"] in ("Aarav", "Kabir"):
            s["score_history"] = history(45, 88 if s["name"] == "Aarav" else 70)

    return {"institution_id": INSTITUTION, "students": students, "checkins": rows, "flags": flags}
