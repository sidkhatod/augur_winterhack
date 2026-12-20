# Augur

**Get through the hardest season of college.** Winter on campus means endsems, short grey days and a hostel that empties out over the break. Augur is a companion that helps students through it, and an early-warning system that gets the ones who are quietly struggling to a counsellor before New Year's Eve, not after.


**An AI wellbeing companion for college students, and an early-warning system that gets struggling students to a human counsellor sooner.** Built on AWS for Winter Hacks (WeMakeDevs x AWS Builder Center, Bharat Builds Tour), 17–20 December 2026.

In our survey of 600+ students at IIT Guwahati, 70.3% of students who felt lonely or distressed said they would use a chatbot, but only 26% said they would take up formal support. Augur sits in that gap: it helps students day to day, notices when things are getting worse, and hands the counsellor a ranked, explained list of who needs a check-in .

> Live demo: https://main.dfe2mdwz640h5.amplifyapp.com · Demo logins in the submission writeup · Video: `<YouTube link>`

## What it does

- **Daily check-in** (30 seconds): mood, sleep, stress, time with people, an optional journal line; optional energy, motivation and workload.
- **Companion chat** that listens first and teaches one CBT technique at a time from a vetted library of nine (thought records, decatastrophising, behavioural activation, behavioural experiments, grounding, slow breathing, progressive muscle relaxation, worry time, problem solving).
- **Safety on every message and every reply**: a multilingual risk lexicon and an LLM triage classifier on the way in, and a reply screen on the way out (no diagnosis, no medication advice, no self-harm detail, no false secrecy), with Amazon Bedrock Guardrails on top when available. A high-risk message skips the AI, shows the crisis card (Tele-MANAS 14416, campus emergency, 112) and pages the on-call counsellor.
- **A student app built from our user flows** (installable on phones and laptops). Students are **anonymous by default**: no name or phone number, just an alias like "Quiet Falcon".
  - **Check-in:** a 20-second check-in (five moods plus chips for emotions, sleep, study, social and health) that opens once a day. Chips map to scores without a model call.
  - **Augur:** the companion chat, with "Augur senses" chips, inline technique cards and a one-tap crisis sheet.
  - **Journal and Insights:** your notes stay on your device. Insights (happiness index, mood calendar, mood vs sleep, patterns, achievements) are worked out in the browser from your own check-ins.
  - **Talk to a counsellor:** preview exactly what the counsellor will see, choose what to include, pick a slot, then share and book.
  - **Daily email reminders** via Amazon SES.
  - **More:** guided meditation and breathing with live-generated ambient sound, calm games and an Around-campus feed. Peer Community is designed and shown as coming soon.
- **A counsellor workspace built from the team's design:**
  - **Students and consent:** students appear as alias IDs (AUG-4821) with a consent badge. Names unlock only at L3 or in an emergency.
  - **Today:** a triage view with respond-by timers (15 minutes for crisis, 24 hours for high, 3 days for elevated).
  - **Live alerts:** a time-stamped 5-step crisis protocol and a response clock.
  - **Referrals:** a board (New, Contacted, Session booked, In care, Closed) with a funnel.
  - **Caseload:** cards with trend and homework, plus a capacity bar.
  - **Student profile:** wellbeing radar, emotions, a check-in heatmap, mood and sleep, plain-language reasons with "not a concern" feedback, a "what you can see" consent card, a care plan and a journey timeline.
  - **Session workspace:** SOAP notes drafted by Augur, a risk check, and homework that appears in the student's app.
  - **Invites:** anonymous invites that students answer from their Home screen.
  - **Planning pages:** Schedule, Cohort insights, Interventions, My impact and the institution Wellness overview, shown with labelled sample data.
- **Early warning**: each night, a Bayesian engine scores every student 0–100 with an 80% interval and a confidence level. It compares each student with their own baseline, uses journal and chat signals, treats missed check-ins as evidence, and dates when a decline began. Counsellor outcomes refit the weights. On simulated cohorts it catches 2–3× more declines than fixed rules at the same false-alarm rate ([how it works](docs/INSIGHTS.md)).
- **Counsellor dashboard**: live alerts pinned on top, then patterns by priority, with 3-week charts, the rules that fired, and outcome buttons whose labels become training data. Unacknowledged alerts are re-paged every 15 minutes.
- **Voice**: dictate check-ins and messages in the browser; replies read aloud by Amazon Polly (Indian English or Hindi).
- **Privacy controls**: five consent toggles, changeable any time, and one-click deletion of all of a student's data.
- **Campus analytics**: weekly campus trends (only for groups of 10+ students) and the funnel from flag raised to counsellor follow-up.

## Architecture

![Augur architecture](docs/architecture.svg)

| Layer | AWS services |
|---|---|
| Identity and API | Amazon Cognito (students / counsellors groups), API Gateway HTTP API with JWT authorizer |
| 1 Sensing | AWS Lambda, DynamoDB, LLM structured extraction via forced tool calls |
| 2 Companion | Strands Agents SDK (AWS open source) driving `openai/gpt-oss-120b` via an OpenAI-compatible API (Groq live; Hugging Face supported); CBT library bundled, with Bedrock Knowledge Bases on S3 Vectors supported |
| 3 Safety | Multilingual lexicon + LLM triage in, deterministic reply screen out, Amazon Bedrock Guardrails when available, Amazon SNS, DynamoDB audit log |
| 4 Insights | Amazon EventBridge schedule, Lambda (pure-Python Mann-Kendall / Mann-Whitney), LLM SOAP drafts |
| Hosting | AWS Amplify Hosting, AWS SAM |

## Repo map

```
backend/
  shared/      config, pydantic models, DynamoDB repos, model client, HTTP helpers
  checkin/     POST/GET /checkins (Layer 1)
  features/    LLM feature extraction + async worker (Layer 1)
  safety/      lexicon, classifier, guardrail, gates, escalation (Layer 3)
  agent/       Strands companion, tools, system prompt, CBT library (Layer 2)
  chat/        POST /chat: gate -> companion -> gate
  insights/    stats, rules.yaml, rule engine, SOAP drafts, nightly job (Layer 4)
  counsellor/  queue, student detail, acknowledge, outcomes, campus analytics
  voice/       Amazon Polly read-aloud
  student/     profile, consent, delete-my-data
infra/template.yaml   all infrastructure (SAM)
frontend/             React + Vite + Amplify UI
scripts/              smoke test, demo seed, demo users, red-team runner, training-data export
deploy.ps1            one-command deploy (smoke test, red team, SAM, demo data, Amplify)
tests/                unit tests + red-team cases
```

## Run it

See **[docs/DEPLOY.md](docs/DEPLOY.md)**. Short version:

```bash
python -m pytest -q                                   # unit tests, no AWS needed
cd infra && sam build && sam deploy --guided          # backend
cd ../frontend && cp .env.example .env.local && npm i && npm run dev
python scripts/seed_demo.py --stack augur             # synthetic demo cohort
```

## Safety, privacy, and honesty

- Augur is a support tool, **not a medical device**, and it never diagnoses. The lexicon, classifier prompt and responses need review by a clinician before any real pilot.
- Students choose what is shared (5 consent toggles). Journal text is stored only if the student allows counsellors to read it; otherwise only derived labels are kept. Imminent-risk escalation is disclosed up front.
- All demo data is **synthetic** (`scripts/demo_data.py`).
- **Model provider:** our AWS account was blocked from Amazon Bedrock model invocation during the event ("Operation not allowed" on every model; AWS Support case open). The language model therefore runs through an OpenAI-compatible API (**Groq** in the live deployment, Hugging Face Inference Providers also supported) on `openai/gpt-oss-120b`. Everything else runs on AWS. `shared/llm.py` switches back to Bedrock with one parameter (`LlmApi=converse`).
- **Data residency:** tables, functions and logs live in Mumbai, but prompts go to a third-party inference provider outside India. Production would use Bedrock with an India geographic inference profile.
- The idea and user research come from our Startup Sprint 2024 work at IIT Guwahati. **All code in this repo was written during Winter Hacks, 17–20 Dec 2026**, with AI assistance (see the writeup's AI tools section).

## License

MIT
