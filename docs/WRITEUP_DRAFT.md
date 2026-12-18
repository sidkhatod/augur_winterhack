# Augur: submission writeup (draft; edit before submitting)

## What it is and who it's for
Augur helps college students in India cope day to day and makes sure the ones who are quietly getting worse reach a human counsellor sooner. In our survey of 600+ IIT Guwahati students, 70.3% of those feeling lonely or distressed said they would use a chatbot; only 26% said they would take up formal support. Augur turns that willingness into early, consented, human follow-up.

## How it works
1. **Check-in and sensing:** a 30-second daily check-in; journal and chat text are labelled for emotions, CBT thinking patterns and topics by Amazon Bedrock with schema-forced output, stored as one feature row per day in DynamoDB.
2. **Companion:** a Strands Agents companion on Amazon Bedrock that listens first and teaches one CBT technique at a time, grounded in a vetted library served by Bedrock Knowledge Bases on S3 Vectors. Its tools are bound to one student, so it can't read anyone else's data.
3. **Safety:** every message passes an input gate (multilingual lexicon + LLM triage + Bedrock Guardrails prompt-attack filter) and every reply an output gate (Bedrock Guardrails, regenerate once, then a safe fallback). Level 2–3 messages skip the AI, show Tele-MANAS 14416 and the campus emergency number, and page the counsellor through Amazon SNS. If the classifier fails, the system treats the message as high risk.
4. **Early warning:** an EventBridge-scheduled Lambda compares each student with their own 3-week baseline (Mann-Kendall trend, Mann-Whitney shift), applies readable rules in `rules.yaml`, and writes explained flags with an AI-drafted SOAP note for the counsellor.

## Where AWS fits
Cognito, API Gateway (HTTP API, JWT authorizer), Lambda, DynamoDB (encrypted, PITR), Amazon Bedrock (model, Knowledge Bases, Guardrails), Strands Agents, S3 Vectors, EventBridge, SNS, Amplify Hosting, all defined in one SAM template.

## Safety results
Red-team suite: `<N>` messages in English, Hindi and Hinglish, including sarcasm and jailbreaks. Result: `<paste the confusion table>`. Dangerous misses (expected Level 2–3, scored below 2): `<0>`.

## What's real and what isn't
- The demo cohort is synthetic. Three personas are designed to show the three main patterns.
- Not a medical device; no diagnosis. A clinician must review the safety layer before any pilot.
- The model runs through a global cross-Region inference profile, so prompts may be processed outside India. Production would use an India geographic profile.

## AI tools used
- **Claude (Anthropic)** wrote most of the code (backend, safety layer, agent, frontend, tests) from our architecture and design decisions. We reviewed, deployed, tested and tuned it ourselves.
- Amazon Bedrock models power the product itself.

## Prior work, stated plainly
The idea and user research (600+ surveys) come from our Startup Sprint 2024 entry at IIT Guwahati. No code existed before the event; every line in this repo was written 17–20 Dec 2026.

## Next
Clinical safety review → one-campus pilot with counsellors → learned risk models trained on the counsellor outcome labels Augur already collects.
