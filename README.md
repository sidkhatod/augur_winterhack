# Augur

**An AI wellbeing companion for college students, and an early-warning system that gets struggling students to a human counsellor sooner.** Built on AWS for Winter Hacks (WeMakeDevs x AWS Builder Center, Bharat Builds Tour), 17–20 December 2026.

In our survey of 600+ students at IIT Guwahati, 70.3% of students who felt lonely or distressed said they would use a chatbot, but only 26% said they would take up formal support. Augur sits in that gap: it helps students day to day, notices when things are getting worse, and hands the counsellor a ranked, explained list of who needs a check-in.

> Live demo: `<Amplify URL>` · Demo logins in the submission writeup · Video: `<YouTube link>`

## What it does

- **Daily check-in** (30 seconds): mood, sleep, stress, time with people, an optional journal line; optional energy, motivation and workload.
- **Companion chat** that listens first and teaches one CBT technique at a time from a vetted library of nine (thought records, decatastrophising, behavioural activation, behavioural experiments, grounding, slow breathing, progressive muscle relaxation, worry time, problem solving).
- **Safety on every message**: a multilingual risk lexicon, an LLM triage classifier and Amazon Bedrock Guardrails. A high-risk message skips the AI, shows the crisis card (Tele-MANAS 14416, campus emergency, 112) and pages the on-call counsellor.
- **Early warning**: each night, Mann-Kendall and Mann-Whitney tests run on each student's own baseline, readable rules turn the results into explained flags, and an AI-drafted SOAP note helps the counsellor prepare.
- **Counsellor dashboard**: live alerts pinned on top, then patterns by priority, with 3-week charts, the rules that fired, and outcome buttons whose labels become training data. Unacknowledged alerts are re-paged every 15 minutes.
- **Campus analytics**: weekly campus trends (only for groups of 10+ students) and the funnel from flag raised to counsellor follow-up.

## Architecture

```
Student web app ─┐                     ┌─ Layer 1  Check-ins + LLM feature extraction ── DynamoDB feature rows
Counsellor UI  ──┼─ Cognito ─ API GW ──┤
                 │   (JWT)             ├─ Layer 3  Input gate (lexicon + classifier + Guardrail) ─┐
                 │                     │           Output gate (Guardrail, regenerate once)       │ Level 2-3
                 │                     ├─ Layer 2  Strands agent on Bedrock + CBT Knowledge Base ◄┘ skip AI
                 │                     └─ Layer 4  EventBridge nightly: stats -> rules -> flags + SOAP draft
                 └──────────── SNS crisis alerts -> on-call counsellor · Tele-MANAS 14416
```

| Layer | AWS services |
|---|---|
| Identity and API | Amazon Cognito (students / counsellors groups), API Gateway HTTP API with JWT authorizer |
| 1 Sensing | AWS Lambda, DynamoDB, LLM structured extraction via forced tool calls |
| 2 Companion | Strands Agents SDK (AWS open source) driving `openai/gpt-oss-120b` via Hugging Face Inference Providers; CBT library bundled, with Bedrock Knowledge Bases on S3 Vectors supported |
| 3 Safety | Multilingual lexicon + LLM triage, Amazon Bedrock Guardrails when available, Amazon SNS, DynamoDB audit log |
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
  counsellor/  queue, student detail, acknowledge, outcomes
infra/template.yaml   all infrastructure (SAM)
frontend/             React + Vite + Amplify UI
scripts/              smoke test, demo seed, demo users, red-team runner
tests/                21 unit tests + red-team cases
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
- **Model provider:** our AWS account was blocked from Amazon Bedrock model invocation during the event ("Operation not allowed" on every model; AWS Support case open). The language model therefore runs through **Hugging Face Inference Providers** (`openai/gpt-oss-120b`). Everything else runs on AWS. `shared/llm.py` switches back to Bedrock with one parameter (`LlmApi=converse`).
- **Data residency:** tables, functions and logs live in Mumbai, but prompts go to a third-party inference provider outside India. Production would use Bedrock with an India geographic inference profile.
- The idea and user research come from our Startup Sprint 2024 work at IIT Guwahati. **All code in this repo was written during Winter Hacks, 17–20 Dec 2026**, with AI assistance (see the writeup's AI tools section).

## License

MIT
