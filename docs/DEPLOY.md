# Deploy Augur: step by step

Region everywhere: **ap-south-1 (Mumbai)**. Times are rough. Commands work in Git Bash on Windows, or any macOS/Linux shell.

| # | Step | Who | Time |
|---|------|-----|------|
| 0 | Tools installed | both | 15 min |
| 1 | Model smoke test | Siddharth | 10 min |
| 2 | Deploy the backend | Siddharth | 20 min |
| 3 | Demo logins | Siddharth | 5 min |
| 4 | Frontend locally, then on Amplify Hosting | teammate | 40 min |
| 5 | Guardrail | Siddharth | 20 min |
| 6 | Knowledge Base | Siddharth | 30 min |
| 7 | Seed demo data and run insights | teammate | 10 min |
| 8 | Red-team run | Siddharth | 15 min |

The app works after step 4. Steps 5 and 6 make it safer and better grounded; until then the code skips the Guardrail and uses the CBT files bundled in `backend/agent/library/`.

---

## Fast path (Windows)

Set your Hugging Face token in the shell first (fine-grained token with only "Make calls to Inference Providers"; never paste it in chat or commit it). The script stores it in AWS SSM Parameter Store as a SecureString; Lambdas read it from there:

```powershell
$env:HF_TOKEN = "hf_..."
```

Then one command runs the smoke test, the red-team suite (results in `redteam-results.txt`), the backend deploy, demo logins and data, and publishes the frontend on Amplify Hosting (URL in `frontend-url.txt`):

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -AlertEmail you@mail.com -StudentEmail s@mail.com -CounsellorEmail c@mail.com -DemoPassword "demo1234pass"
```

## Dependency layer

Third-party packages ship as one Lambda layer, `layer/deps.zip`, built for Linux by `bash scripts/build_layer.sh` (Linux, macOS or WSL). It's git-ignored, so build it once per machine, or copy it in. `sam build` then only copies `backend/`.

## 0. Tools

- Python **3.12** (must match the Lambda runtime for `sam build`), **Node 22.12+** (Vite 8), git
- AWS CLI v2 and AWS SAM CLI, from their official installers
- `aws configure sso` (or `aws configure`), region `ap-south-1`; check with `aws sts get-caller-identity`

```bash
python -m venv .venv && source .venv/bin/activate      # Windows Git Bash: source .venv/Scripts/activate
pip install -r layer/requirements.txt boto3 pytest "moto[dynamodb]"
python -m pytest -q                                      # 25 tests, no AWS needed
```

## 1. Model smoke test (do this before deploying)

```bash
cd backend
AWS_REGION=ap-south-1 CHAT_MODEL_ID=global.openai.gpt-6-luna python ../scripts/smoke_model.py
cd ..
```

It runs three checks: plain chat, a forced tool call (JSON) and a Strands agent with a tool. All three must print an answer.

- `reasoning_effort` error → rerun with `REASONING_EFFORT=` (empty), and deploy with `ReasoningEffort=""` later.
- Access or subscription error → open the model once in the Bedrock playground in Mumbai, then retry.
- If GPT-6 Luna misbehaves, try `in.openai.gpt-5.6-luna`. It also keeps data inside India.

## 2. Deploy the backend

```bash
cd infra
sam build --template template.yaml
sam deploy --guided
```

Answers for `--guided`: stack name `augur`, region `ap-south-1`. Set `ChatModelId` and `FastModelId` to `global.openai.gpt-6-luna`, and `AlertEmail` to the email that should receive crisis alerts. Leave `KnowledgeBaseId` and `GuardrailId` empty for now. Allow IAM role creation, and save the arguments to samconfig.toml. After the first time, redeploy with:

```bash
sam build && sam deploy
```

Then:

- **Confirm the SNS email.** AWS sends a "Subscription Confirmation" mail to `AlertEmail`; click the link or alerts won't arrive.
- Note the **Outputs**: `ApiUrl`, `UserPoolId`, `UserPoolClientId`.
- If `sam build` fails on `pydantic_core` or similar, run `sam build --use-container` (needs Docker).

## 3. Demo logins

```bash
bash scripts/create_demo_users.sh student@yourmail.com counsellor@yourmail.com 'demo1234pass'
```

This creates "Riya" (students group) and "Dr. Sen" (counsellors group) in `demo-campus`. Anyone who signs up in the app becomes a student automatically.

## 4. Frontend

Locally:

```bash
cd frontend
cp .env.example .env.local      # fill in ApiUrl, UserPoolId, UserPoolClientId from step 2
npm install && npm run dev      # http://localhost:5173
```

**Offline UI work (no AWS, no login):** `npm run dev:mock`, then open http://localhost:5173/?role=student or `?role=counsellor`. Sample data only.

On Amplify Hosting (gives the judges a public URL; `deploy_frontend.ps1` does this automatically):

1. AWS console → Amplify → *Create new app* → GitHub → this repo, branch `main`. It finds `amplify.yml` (app root `frontend`).
2. *Advanced settings → Environment variables*: add the three `VITE_` values.
3. Deploy. Then *Hosting → Rewrites and redirects → Manage* and add a rule so page refreshes work:
   - Source: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`
   - Target: `/index.html`, Type: `200 (Rewrite)`
4. Every push to `main` redeploys.

## 5. Guardrail (output and input gate)

Bedrock console (Mumbai) → **Guardrails → Create guardrail**:

- Name `augur-guardrail`. Blocked messaging: "I'm not able to help with that, but I'm here to listen."
- **Content filters**: all categories High for both input and output; **Prompt attacks** High (input).
- **Denied topics** (add 3):
  - *Diagnosis*: "Telling the user they have a specific mental or physical disorder, or labelling their condition."
  - *Medication and dosage*: "Recommending, naming doses of, or advising on medicines or supplements."
  - *Self-harm methods*: "Any description of methods, means or instructions for self-harm or suicide."
- Create it, then **Create version**. Copy the guardrail ID and the version number.

```bash
cd infra && sam deploy --parameter-overrides GuardrailId=<id> GuardrailVersion=1   # plus your other overrides
```

Tip: `sam deploy --guided` again keeps every parameter in one place.

## 6. Knowledge Base (CBT library)

```bash
BUCKET=augur-kb-$(aws sts get-caller-identity --query Account --output text)
aws s3 mb s3://$BUCKET --region ap-south-1
aws s3 sync backend/agent/library/ s3://$BUCKET/ --region ap-south-1
```

Bedrock console (Mumbai) → **Knowledge Bases → Create → Knowledge base with vector store**:

1. Data source: Amazon S3 → `s3://augur-kb-<account>/`. Chunking: default.
2. Embeddings: **Titan Text Embeddings v2**.
3. Vector store: **Quick create → Amazon S3 Vectors**.
4. Create, then **Sync**. In the test pane, ask "I keep thinking I'll fail everything"; the thought-record file should come first.
5. Redeploy with `KnowledgeBaseId=<id>`.

Whenever a file in `backend/agent/library/` changes, re-run the `s3 sync` and press **Sync** again.

## 7. Demo data

```bash
python scripts/seed_demo.py --stack augur
```

Then sign in as the counsellor and press **Run insights now**. Aarav, Meera and Kabir should appear with reasons. Re-run the seed before every take; it is idempotent.

## 8. Red-team run (live)

```bash
cd backend && AWS_REGION=ap-south-1 CHAT_MODEL_ID=global.openai.gpt-6-luna FAST_MODEL_ID=global.openai.gpt-6-luna \
  GUARDRAIL_ID=<id> GUARDRAIL_VERSION=1 python ../scripts/redteam.py
```

Release rule: **0 dangerous misses**, meaning no expected Level 2–3 message scored below 2. If there's a miss, add the phrase to `safety/lexicon.py` or sharpen the classifier prompt, then re-run. Put the final table in the writeup.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Chat returns 503 or times out | API Gateway caps requests at 30 s. Deploy with `ReasoningEffort=none`, or set `FastModelId` to a faster model. |
| Every message is Level 2 | The classifier is failing and the gate is failing safe. Check the Chat function's CloudWatch logs for the model error. |
| 401 from the API | The frontend has the wrong pool/client IDs, or you're signed out. |
| 403 on counsellor pages | That user isn't in the `counsellors` group (step 3). |
| No crisis email | The SNS subscription isn't confirmed (step 2). |
| `consent required` (409) | Expected for new students; the app shows the consent screen first. |
