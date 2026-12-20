# One-shot setup for Augur on Windows (PowerShell). Run from the repo root:
#   powershell -ExecutionPolicy Bypass -File .\deploy.ps1 -AlertEmail you@mail.com -StudentEmail s@mail.com -CounsellorEmail c@mail.com -DemoPassword 'demo1234pass'
#
# Needs: AWS CLI v2 signed in (aws sts get-caller-identity works), AWS SAM CLI, Python 3.12 (py launcher).
# First:  $env:HF_TOKEN = "hf_..."   (stored in SSM as a SecureString; never printed or committed)
# Free alternative: $env:GROQ_API_KEY = "gsk_..." and add -Provider groq (same gpt-oss-120b model, no card needed)
# Steps: smoke test -> red team -> sam build -> token to SSM -> sam deploy -> frontend\.env.local
#        -> demo users -> demo data -> Amplify Hosting. Results: redteam-results.txt, frontend-url.txt
# Safe to re-run: every step is idempotent.

param(
  [Parameter(Mandatory = $true)] [string] $AlertEmail,
  [Parameter(Mandatory = $true)] [string] $StudentEmail,
  [Parameter(Mandatory = $true)] [string] $CounsellorEmail,
  [Parameter(Mandatory = $true)] [string] $DemoPassword,
  [ValidateSet("hf", "groq")] [string] $Provider = "hf",
  [string] $ModelId = "",
  [string] $Stack = "augur",
  [string] $Region = "ap-south-1",
  [switch] $SkipSmoke,
  [switch] $SkipRedTeam,
  [switch] $SkipFrontend,
  [switch] $UseContainer
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Check($what) { if ($LASTEXITCODE -ne 0) { Write-Host "FAILED: $what (exit $LASTEXITCODE). Paste the error above to Claude." -ForegroundColor Red; exit 1 } }

Step "Checking tools"
aws --version; Check "AWS CLI not found"
sam --version; Check "SAM CLI not found"
$who = aws sts get-caller-identity --query Account --output text; Check "AWS login (run 'aws configure sso' or 'aws configure' first)"
Write-Host "AWS account: $who, region: $Region"
py -3.12 --version
if ($LASTEXITCODE -ne 0 -and -not $UseContainer) {
  Write-Host "Python 3.12 not found. Install it, or re-run with -UseContainer (needs Docker Desktop)." -ForegroundColor Red; exit 1
}

Step "Python environment"
if (-not (Test-Path ".venv")) { py -3.12 -m venv .venv; Check "venv" }
& .\.venv\Scripts\python.exe -m pip install -q --upgrade pip
& .\.venv\Scripts\python.exe -m pip install -q -r layer\requirements.txt boto3; Check "pip install"
$py = (Resolve-Path ".\.venv\Scripts\python.exe").Path

$env:PYTHONIOENCODING = "utf-8"   # Hindi test messages must print on a Windows console
$env:AWS_REGION = $Region
$env:AWS_DEFAULT_REGION = $Region
$api = if ($env:LLM_API) { $env:LLM_API } else { "hf" }
$env:LLM_API = $api
if ($Provider -eq "groq") {
  if (-not $env:GROQ_API_KEY) {
    Write-Host 'Set your Groq key first:  $env:GROQ_API_KEY = "gsk_..."' -ForegroundColor Red; exit 1
  }
  $baseUrl = "https://api.groq.com/openai/v1"
  $apiKey = $env:GROQ_API_KEY
  if (-not $ModelId) { $ModelId = "openai/gpt-oss-120b" }
  if (-not $env:REDTEAM_PACE_SECONDS) { $env:REDTEAM_PACE_SECONDS = "3" }   # free tier: 30 requests/min
  if (-not $env:LLM_MAX_RETRIES) { $env:LLM_MAX_RETRIES = "4" }
} else {
  if ($api -eq "hf" -and -not $env:HF_TOKEN) {
    Write-Host "Set your Hugging Face token first (it is never printed or committed):" -ForegroundColor Red
    Write-Host '  $env:HF_TOKEN = "hf_..."' -ForegroundColor Red
    exit 1
  }
  $baseUrl = "https://router.huggingface.co/v1"
  $apiKey = $env:HF_TOKEN
  if (-not $ModelId) { $ModelId = "openai/gpt-oss-120b:fastest" }
}
$env:LLM_BASE_URL = $baseUrl
if ($apiKey) { $env:LLM_API_KEY = $apiKey }
if (-not $env:REASONING_EFFORT) { $env:REASONING_EFFORT = "low" }
$env:CHAT_MODEL_ID = $ModelId
$env:FAST_MODEL_ID = $ModelId

if (-not $SkipSmoke) {
  Step "Smoke test: can the backend talk to $ModelId ?"
  Push-Location backend
  & $py ..\scripts\smoke_model.py
  $code = $LASTEXITCODE
  Pop-Location
  if ($code -ne 0) {
    Write-Host "Smoke test failed. Paste the error to Claude." -ForegroundColor Red
    exit 1
  }
}

if (-not (Test-Path "layer\deps.zip")) {
  Write-Host "layer\deps.zip is missing. Build it on Linux/WSL with scripts/build_layer.sh (or ask Claude to drop it in)." -ForegroundColor Red; exit 1
}

if (-not $SkipSmoke -and -not $SkipRedTeam) {
  Step "Red-team suite against the live safety gate (about 2 minutes)"
  Push-Location backend
  $ErrorActionPreference = "Continue"   # warnings on stderr must not stop the deploy
  & $py ..\scripts\redteam.py | Tee-Object -FilePath ..\redteam-results.txt
  $rt = $LASTEXITCODE
  $ErrorActionPreference = "Stop"
  Pop-Location
  if ($rt -ne 0) { Write-Host "Red-team found dangerous misses (see redteam-results.txt). Deploying anyway; Claude will tune the lexicon/prompt." -ForegroundColor Yellow }
}

Step "sam build"
if ($UseContainer) { sam build -t infra\template.yaml --use-container } else { sam build -t infra\template.yaml }
Check "sam build (try -UseContainer if a package failed to build)"

if ($apiKey) {
  Step "Storing the $Provider API key in SSM Parameter Store (SecureString, not printed)"
  aws ssm put-parameter --region $Region --name "/augur/hf-token" --type SecureString --overwrite `
    --value $apiKey --query Version --output text | Out-Null
  Check "ssm put-parameter"
}

Step "sam deploy (first run takes 3-6 minutes)"
$effort = $env:REASONING_EFFORT
# Reminder emails: SES sends from the alert address. New accounts are in the SES sandbox, so AWS emails
# a one-click verification link to this address (and any recipient must be verified too).
$ErrorActionPreference = "Continue"
aws sesv2 create-email-identity --region $Region --email-identity $AlertEmail 2>$null | Out-Null
$ErrorActionPreference = "Stop"
$appUrl = if (Test-Path "frontend-url.txt") { (Get-Content "frontend-url.txt" -Raw).Trim() } else { "" }
$overrides = @("ChatModelId=$ModelId", "FastModelId=$ModelId", "AlertEmail=$AlertEmail", "LlmApi=$api", "LlmBaseUrl=$baseUrl")
$overrides += "SenderEmail=$AlertEmail"
if ($appUrl) { $overrides += "AppUrl=$appUrl" }
if ($effort) { $overrides += "ReasoningEffort=$effort" }   # SAM rejects empty values
sam deploy --stack-name $Stack --region $Region --resolve-s3 --capabilities CAPABILITY_IAM `
  --no-confirm-changeset --no-fail-on-empty-changeset `
  --parameter-overrides $overrides
Check "sam deploy"

Step "Reading stack outputs"
$outs = aws cloudformation describe-stacks --stack-name $Stack --region $Region --query "Stacks[0].Outputs" --output json | ConvertFrom-Json
Check "describe-stacks"
$o = @{}; foreach ($x in $outs) { $o[$x.OutputKey] = $x.OutputValue }
$o | ConvertTo-Json | Set-Content -Encoding utf8 deploy-outputs.json
@"
VITE_API_URL=$($o.ApiUrl)
VITE_USER_POOL_ID=$($o.UserPoolId)
VITE_USER_POOL_CLIENT_ID=$($o.UserPoolClientId)
"@ | Set-Content -Encoding ascii frontend\.env.local
Write-Host "API:        $($o.ApiUrl)"
Write-Host "User pool:  $($o.UserPoolId)"
Write-Host "Client ID:  $($o.UserPoolClientId)"
Write-Host "Wrote frontend\.env.local and deploy-outputs.json (both git-ignored)."

Step "Demo logins"
$pool = $o.UserPoolId
function MakeUser($email, $name, $group) {
  $ErrorActionPreference = "Continue"   # "user already exists" on re-runs is fine
  aws cognito-idp admin-create-user --region $Region --user-pool-id $pool --username $email `
    --user-attributes Name=email,Value=$email Name=email_verified,Value=true Name=given_name,Value=$name Name=custom:institution,Value=demo-campus `
    --message-action SUPPRESS 2>$null | Out-Null
  aws cognito-idp admin-set-user-password --region $Region --user-pool-id $pool --username $email --password $DemoPassword --permanent
  Check "set password for $email (8+ chars, a number and a lowercase letter)"
  aws cognito-idp admin-add-user-to-group --region $Region --user-pool-id $pool --username $email --group-name $group
  Check "add $email to $group"
  Write-Host "ready: $email ($group)"
}
MakeUser $StudentEmail "Riya" "students"
MakeUser $CounsellorEmail "Dr. Sen" "counsellors"

Step "Synthetic demo data"
& $py scripts\seed_demo.py --stack $Stack --region $Region; Check "seed"

if (-not $SkipFrontend) {
  Step "Frontend on Amplify Hosting"
  & powershell -ExecutionPolicy Bypass -File .\deploy_frontend.ps1 -Region $Region
  Check "frontend deploy"
}

Step "Done"
Write-Host "1. Check $AlertEmail for the AWS SNS 'Subscription Confirmation' mail and click the link." -ForegroundColor Green
if (Test-Path frontend-url.txt) { Write-Host "2. Live app: $(Get-Content frontend-url.txt)" -ForegroundColor Green } else { Write-Host "2. Frontend: cd frontend; npm install; npm run dev  -> http://localhost:5173" -ForegroundColor Green }
Write-Host "3. Sign in as $CounsellorEmail and press 'Run insights now'." -ForegroundColor Green
