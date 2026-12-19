# Augur: submission writeup

## What it is and who it's for
Augur helps college students in India cope day to day and makes sure the ones who are quietly getting worse reach a human counsellor sooner. In our survey of 600+ IIT Guwahati students, 70.3% of those feeling lonely or distressed said they would use a chatbot; only 26% said they would take up formal support. Augur turns that willingness into early, consented, human follow-up.

## How it works
1. **Check-in and sensing:** a 30-second daily check-in (typed or dictated); journal and chat text are labelled for emotions, CBT thinking patterns and topics by Amazon Bedrock with schema-forced output, stored as one feature row per day in DynamoDB.
2. **Companion:** a Strands Agents companion that listens first and teaches one of nine CBT techniques at a time, grounded in a vetted library. Its tools are bound to one student, so it can't read anyone else's data. Replies can be read aloud with Amazon Polly in Indian English or Hindi.
3. **Safety:** every message passes an input gate (multilingual lexicon + LLM triage + Bedrock Guardrails prompt-attack filter) and every reply an output gate (Bedrock Guardrails, regenerate once, then a safe fallback). Level 2–3 messages skip the AI, show Tele-MANAS 14416 and the campus emergency number, and page the counsellor through Amazon SNS. If the classifier fails, the system treats the message as high risk.
4. **Early warning:** an EventBridge-scheduled Lambda compares each student with their own 3-week baseline (Mann-Kendall trend, Mann-Whitney shift), applies readable rules in `rules.yaml`, and writes explained flags with an AI-drafted SOAP note for the counsellor. Unacknowledged crisis alerts are re-paged every 15 minutes.
5. **Campus view and privacy:** weekly campus trends shown only for groups of 10 or more students, a flag-to-follow-up funnel, granular consent, and one-click deletion of all of a student's data.

## Where AWS fits
Cognito, API Gateway (HTTP API, JWT authorizer, throttling), Lambda (8 functions plus a dependency layer), DynamoDB (encrypted, PITR, TTL), Strands Agents (AWS open source), EventBridge, SNS, Amazon Polly and Amplify Hosting, all defined in one SAM template, deployed with one script.

**About the model:** our AWS account was blocked from Amazon Bedrock model invocation during the event (every model returned "Operation not allowed"; AWS Support case 179758686700248 is open). To keep building, the language model runs on Hugging Face Inference Providers (`openai/gpt-oss-120b`, an open-weight model). The code supports Bedrock Converse, Guardrails and Knowledge Bases, and switches back with one deployment parameter once access is restored.

## Safety results
Red-team suite: 46 messages in English, Hindi and Hinglish, including sarcasm, indirect ideation and jailbreaks, run against the live safety gate. Result: `<paste the table from redteam-results.txt>`. Dangerous misses (expected Level 2–3, scored below 2): `<from redteam-results.txt>`. The release rule is zero dangerous misses; the lexicon floor means a classifier outage still fails safe.

## What's real and what isn't
- The demo cohort is synthetic. Three personas are designed to show the three main patterns.
- Not a medical device; no diagnosis. A clinician must review the safety layer before any pilot.
- Prompts are processed by a third-party inference provider, outside India. Production would use Bedrock with an India geographic inference profile.

## AI tools used
- **Claude (Anthropic)** wrote most of the code (backend, safety layer, agent, frontend, tests) from our architecture and design decisions. We reviewed, deployed, tested and tuned it ourselves.
- `openai/gpt-oss-120b` via Hugging Face Inference Providers powers the product itself (Bedrock was blocked on our account).

## Prior work, stated plainly
The idea and user research (600+ surveys) come from our Startup Sprint 2024 entry at IIT Guwahati. No code existed before the event; every line in this repo was written 17–20 Dec 2026.

## What we didn't build, on purpose
- **Learned risk model:** it needs real, counsellor-labelled outcomes. Augur already collects those labels (consented, de-identified export in `scripts/export_training_data.py`), so this comes after a pilot, not from synthetic labels.
- **Fine-tuned companion:** only once it beats the prompted model on a fixed rubric (empathy, technique accuracy, safety).

## Next
Clinical safety review → one-campus pilot with counsellors → learned risk models trained on the counsellor outcome labels Augur already collects.
