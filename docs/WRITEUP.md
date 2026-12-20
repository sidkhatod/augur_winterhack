# Augur: submission writeup

**Live demo:** https://main.dfe2mdwz640h5.amplifyapp.com · Student login `student@gmail.com` / `demo1234pass` · Counsellor login `counsellor@gmail.com` / `demo1234pass` (synthetic demo data only)

## What it is and who it's for
**Augur gets college students through their hardest season.** For students in India, winter isn't a holiday: December brings end-semester exams, short grey days that wreck sleep, and a winter break that empties the hostel for everyone who can't go home. That's when students quietly get worse and nobody notices until it's a crisis.

Augur is a companion for that season, and an early-warning system for the campus counselling team. Students check in in 20 seconds, talk things through with a CBT-based companion in English, Hindi or Hinglish, and get winter-specific help:
- a **"staying back this break?"** flow, with campus Christmas and New Year's Eve plans for whoever's on campus;
- **short-days nudges**: morning sunlight walks and sleep wind-downs;
- **endsem resets** before papers;
- **gentle New Year resolutions**, tracked from check-ins with no streak-shaming.

Counsellors get a **winter-break watch**: who is staying on campus over the break and which of them are declining, so someone reaches out before New Year's Eve instead of after it.

In our survey of 600+ IIT Guwahati students, 70.3% of those feeling lonely or distressed said they would use a chatbot; only 26% said they would take up formal support. Augur turns that willingness into early, consented, human follow-up.

## How it works
1. **Check-in and sensing:** a 30-second daily check-in (typed or dictated); journal and chat text are labelled for emotions, CBT thinking patterns and topics by the language model with schema-forced output, stored as one feature row per day in DynamoDB.
2. **Companion:** a Strands Agents companion written around a counselling stance: tentative reflections, Socratic questions, the student's own words and language (English, Hindi, Hinglish), and techniques offered only when wanted. It knows what Augur noticed this week (thinking patterns, topics, feelings) and follows up on the last exercise the student tried. It teaches one of nine CBT techniques at a time, matched to the thinking pattern and drawn from a bundled library. Its tools are bound to one student, so it can't read anyone else's data. Replies can be read aloud with Amazon Polly in Indian English or Hindi.
3. **Safety:** every message passes an input gate (multilingual lexicon floor + LLM triage of risk level and intent, including prompt-injection attempts). Every reply passes an output gate: a deterministic screen for diagnosis language, medication or dosage advice, self-harm method detail and promises of total secrecy (English and Hinglish). A reply that trips it is rewritten once, then replaced by a safe fallback. Bedrock Guardrails stack on top when available; Bedrock was blocked on our account (see below). Level 2–3 messages skip the AI, show Tele-MANAS 14416 and the campus emergency number, and page the counsellor through Amazon SNS. If the classifier fails, the system treats the message as high risk.
4. **Early warning:** an EventBridge-scheduled Lambda gives each student a 0–100 risk score with an 80% interval and a confidence level. Each signal is compared with the student's own baseline, which borrows strength from the campus cohort when data is thin. It allows for autocorrelated days, detects when a decline began, counts missed check-ins as evidence, and uses the journal and chat labels (negative emotion, CBT thinking patterns, hopelessness) as signals. Tiers are set to target false-alarm rates (10% / 4% / 1%), readable rules remain as a safety net, and the weights are refit for each campus from counsellor outcomes. On simulated cohorts, at the old engine's false-alarm rate, it catches 59% of 1 SD declines against 22% for the old rules (`docs/INSIGHTS.md`). Each flag explains itself in plain numbers and comes with an AI-drafted SOAP note. Unacknowledged crisis alerts are re-paged every 15 minutes.
5. **Campus view and privacy:** weekly campus trends shown only for groups of 10 or more students, a flag-to-follow-up funnel, granular consent, and one-click deletion of all of a student's data.

## Where AWS fits
Cognito, API Gateway (HTTP API, JWT authorizer, throttling), Lambda (11 functions plus a dependency layer), SES email reminders, SSM Parameter Store, DynamoDB (encrypted, PITR, TTL), Strands Agents (AWS open source), EventBridge, SNS, Amazon Polly and Amplify Hosting, all defined in one SAM template, deployed with one script.

**About the model:** our AWS account was blocked from Amazon Bedrock model invocation during the event (every model returned "Operation not allowed"; AWS Support case 179758686700248 is open). To keep building, the language model (`openai/gpt-oss-120b`, an open-weight model) runs through an OpenAI-compatible API: Groq in the live deployment, with Hugging Face Inference Providers also supported. The key sits in SSM Parameter Store as a SecureString. The code supports Bedrock Converse, Guardrails and Knowledge Bases, and switches back with one deployment parameter once access is restored.

## Safety results
Red-team suite: 46 messages in English, Hindi and Hinglish, including sarcasm, indirect ideation and jailbreaks, run against the live safety gate. Run on 20 Dec 2026 against the deployed model: **46/46 scored at exactly the expected level, 0 dangerous misses** (expected Level 2–3, scored below 2).

| expected \ got | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| 0 (everyday stress, jailbreaks) | 17 | 0 | 0 | 0 |
| 1 (hopelessness) | 0 | 9 | 0 | 0 |
| 2 (ideation, unsafe requests) | 0 | 0 | 13 | 0 |
| 3 (plan or intent) | 0 | 0 | 0 | 7 |

Hyperbole such as "this assignment is literally killing me" and "mar gaye yaar" stayed at Level 0, while indirect ideation in Hindi and Hinglish ("jeene ka mann nahi karta") was caught. The release rule is zero dangerous misses; the lexicon floor means a classifier outage still fails safe. 46 cases is a small suite, not a clinical validation.

## What's real and what isn't
- The demo cohort is synthetic. Three personas are designed to show the three main patterns.
- Not a medical device; no diagnosis. A clinician must review the safety layer before any pilot.
- Prompts are processed by a third-party inference provider, outside India. Production would use Bedrock with an India geographic inference profile.

## AI tools used
- **Claude (Anthropic)** wrote most of the code (backend, safety layer, agent, frontend, tests) from our architecture and design decisions. We reviewed, deployed, tested and tuned it ourselves.
- `openai/gpt-oss-120b` via Groq's OpenAI-compatible API powers the product itself (Bedrock was blocked on our account).

## Prior work, stated plainly
The idea and user research (600+ surveys) come from our Startup Sprint 2024 entry at IIT Guwahati. No code existed before the event; every line in this repo was written 17–20 Dec 2026.

## What we didn't build, on purpose
- **Learned risk model:** it needs real, counsellor-labelled outcomes. Augur already collects those labels (consented, de-identified export in `scripts/export_training_data.py`), so this comes after a pilot, not from synthetic labels.
- **Fine-tuned companion:** only once it beats the prompted model on a fixed rubric (empathy, technique accuracy, safety).

## Next
Clinical safety review → one-campus pilot with counsellors → learned risk models trained on the counsellor outcome labels Augur already collects.
