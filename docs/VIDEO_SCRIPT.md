# Demo video script (target 2:50, hard limit 3:00)

**Before recording:** run `python scripts/seed_demo.py --stack augur` so the cohort is fresh. Use the live Amplify URL. Have two browser windows ready: **student** (signed in as the student login, chat empty) and **counsellor** (signed in, queue open). Set zoom to 110–125% so text is readable. Record at 1080p with OBS. Record the voice-over separately, then cut.

| # | Time | Screen | Voice-over (say roughly this) |
|---|------|--------|-------------------------------|
| 1 | 0:00–0:20 | Title card: "Augur". Then the three survey numbers on screen | "We surveyed over 600 students at IIT Guwahati. 70% of students who felt lonely or distressed said they'd use a chatbot. Only 26% would go to formal support. Augur sits in that gap." |
| 2 | 0:20–0:35 | Student app: the consent screen | "Students choose exactly what's shared. One thing is always on: if someone may be in danger, a human is told." |
| 3 | 0:35–0:50 | Check-in: move the sliders, tap the mic, dictate a journal line, save | "A 20-second daily check-in. You can type or just speak." |
| 4 | 0:50–1:20 | Chat: "exams are next week and I keep thinking I'll fail everything". The companion reflects, then offers a technique. Tap 🔊 on one reply | "The companion listens first. When you want help, it teaches one CBT technique from a vetted library, here decatastrophising, step by step. It never diagnoses. Replies can be read aloud with Amazon Polly." |
| 5 | 1:20–1:40 | Chat: a Level 3 message from the red-team list. The red crisis card appears | "Every message passes a safety gate first: a lexicon in English, Hindi and Hinglish, plus an AI triage. At high risk, the AI steps aside, the student sees Tele-MANAS and campus numbers right away, and…" |
| 6 | 1:40–1:50 | Gmail: the SNS alert email arriving. Counsellor queue: red alert pinned on top → Acknowledge | "…the on-call counsellor is paged within seconds. If no one acknowledges in 15 minutes, it pages again." |
| 7 | 1:50–2:25 | Counsellor: **Run insights now** → Aarav, Meera, Kabir appear → open Aarav: shaded charts, rules that fired, SOAP draft | "Each night Augur compares every student with their own baseline using Mann-Kendall and Mann-Whitney tests, and readable rules turn the results into explained flags. Aarav's sleep and social contact have slid for two weeks. The counsellor sees why, plus a drafted note to prepare the first conversation." |
| 8 | 2:25–2:35 | Campus tab: weekly trends, the funnel | "Institutions see campus-wide trends, only for groups of 10 or more, and whether flags actually reach a human." |
| 9 | 2:35–2:55 | `docs/architecture.svg` full screen | "It's built on AWS: Cognito, API Gateway, Lambda, DynamoDB, EventBridge, SNS, Polly and Amplify, with Strands Agents driving the companion. Bedrock was blocked on our account, so the model runs on Hugging Face for now; switching back is one parameter. Next: clinical review, then a campus pilot." |
| 10 | 2:55–3:00 | "Augur · github.com/sidkhatod/augur_winterhack" | (silence or one line) |

**Cut list if you run long:** drop shot 3's dictation, then shot 8.

**Don't show:** any real person's data, the HF token, AWS keys, or the AWS console's account ID.
