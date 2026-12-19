# Build the React app and publish it on AWS Amplify Hosting (manual deployment, no GitHub link needed).
# Called at the end of deploy.ps1; can also be run on its own after frontend changes:
#   powershell -ExecutionPolicy Bypass -File .\deploy_frontend.ps1
param(
  [string] $Region = "ap-south-1",
  [string] $AppName = "augur",
  [string] $Branch = "main"
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Check($what) { if ($LASTEXITCODE -ne 0) { Write-Host "FAILED: $what (exit $LASTEXITCODE). Paste the error above to Claude." -ForegroundColor Red; exit 1 } }

if (-not (Test-Path "frontend\.env.local")) { Write-Host "frontend\.env.local missing: run deploy.ps1 first." -ForegroundColor Red; exit 1 }
$nodeMajor = [int]((node -v).TrimStart("v").Split(".")[0])
if ($nodeMajor -lt 22) { Write-Host "Node 22+ needed (you have $(node -v)). winget install OpenJS.NodeJS.LTS" -ForegroundColor Red; exit 1 }

Step "Building the frontend"
Push-Location frontend
npm install --no-audit --no-fund; Check "npm install"
npm run build; Check "npm run build"
Pop-Location

Step "Packaging"
$zip = Join-Path $PSScriptRoot "amplify-dist.zip"
if (Test-Path $zip) { Remove-Item $zip }
Compress-Archive -Path "frontend\dist\*" -DestinationPath $zip

Step "Amplify app"
$appId = aws amplify list-apps --region $Region --query "apps[?name=='$AppName'].appId | [0]" --output text; Check "list-apps"
$rules = '[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp|mp3)$)([^.]+$)/>","target":"/index.html","status":"200"}]'
$rulesFile = Join-Path $PSScriptRoot "amplify-rules.json"
[System.IO.File]::WriteAllText($rulesFile, $rules)
$rulesUri = "file://" + ($rulesFile -replace '\\', '/')
if (-not $appId -or $appId -eq "None") {
  $appId = aws amplify create-app --region $Region --name $AppName --platform WEB --custom-rules $rulesUri --query "app.appId" --output text
  Check "create-app"
  Write-Host "created app $appId"
} else {
  aws amplify update-app --region $Region --app-id $appId --custom-rules $rulesUri | Out-Null; Check "update-app"
}
$ErrorActionPreference = "Continue"
aws amplify get-branch --region $Region --app-id $appId --branch-name $Branch 2>$null | Out-Null
$hasBranch = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = "Stop"
if (-not $hasBranch) {
  aws amplify create-branch --region $Region --app-id $appId --branch-name $Branch | Out-Null; Check "create-branch"
}

Step "Uploading"
$dep = aws amplify create-deployment --region $Region --app-id $appId --branch-name $Branch --output json | ConvertFrom-Json; Check "create-deployment"
Invoke-WebRequest -Uri $dep.zipUploadUrl -Method Put -InFile $zip -ContentType "application/zip" -UseBasicParsing | Out-Null
aws amplify start-deployment --region $Region --app-id $appId --branch-name $Branch --job-id $dep.jobId | Out-Null; Check "start-deployment"

Step "Waiting for Amplify"
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 5
  $status = aws amplify get-job --region $Region --app-id $appId --branch-name $Branch --job-id $dep.jobId --query "job.summary.status" --output text
  if ($status -in @("SUCCEED", "FAILED", "CANCELLED")) { break }
}
if ($status -ne "SUCCEED") { Write-Host "Amplify deployment status: $status" -ForegroundColor Red; exit 1 }
Remove-Item $zip, $rulesFile -ErrorAction SilentlyContinue

$url = "https://$Branch.$appId.amplifyapp.com"
$url | Set-Content -Encoding ascii frontend-url.txt
Write-Host "`nLive at: $url" -ForegroundColor Green
