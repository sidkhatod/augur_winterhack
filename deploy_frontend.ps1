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
# Not Compress-Archive: on Windows PowerShell 5.1 it writes "assets\x.js" (backslashes), which Amplify
# serves at the wrong path, so the page loads blank. Build the zip with forward-slash entry names.
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$dist = (Resolve-Path "frontend\dist").Path
$za = [System.IO.Compression.ZipFile]::Open($zip, [System.IO.Compression.ZipArchiveMode]::Create)
Get-ChildItem $dist -Recurse -File | ForEach-Object {
  $rel = $_.FullName.Substring($dist.Length + 1) -replace '\\', '/'
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($za, $_.FullName, $rel) | Out-Null
}
$za.Dispose()

function Try-Amplify($r) {
  # Returns the live URL, or $null if Amplify refuses in this region (new accounts have low app quotas).
  $ErrorActionPreference = "Continue"
  Step "Amplify Hosting in $r"
  $appId = aws amplify list-apps --region $r --query "apps[?name=='$AppName'].appId | [0]" --output text 2>$null
  if ($LASTEXITCODE -ne 0) { return $null }
  if (-not $appId -or $appId -eq "None") {
    $appId = aws amplify create-app --region $r --name $AppName --platform WEB --custom-rules $rulesUri --query "app.appId" --output text 2>&1
    if ($LASTEXITCODE -ne 0) { Write-Host "  Amplify refused in ${r}: $appId" -ForegroundColor Yellow; return $null }
    Write-Host "  created app $appId"
  } else {
    aws amplify update-app --region $r --app-id $appId --custom-rules $rulesUri | Out-Null
  }
  aws amplify get-branch --region $r --app-id $appId --branch-name $Branch 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    aws amplify create-branch --region $r --app-id $appId --branch-name $Branch | Out-Null
    if ($LASTEXITCODE -ne 0) { return $null }
  }
  $dep = aws amplify create-deployment --region $r --app-id $appId --branch-name $Branch --output json | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { return $null }
  Invoke-WebRequest -Uri $dep.zipUploadUrl -Method Put -InFile $zip -ContentType "application/zip" -UseBasicParsing | Out-Null
  aws amplify start-deployment --region $r --app-id $appId --branch-name $Branch --job-id $dep.jobId | Out-Null
  if ($LASTEXITCODE -ne 0) { return $null }
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Seconds 5
    $status = aws amplify get-job --region $r --app-id $appId --branch-name $Branch --job-id $dep.jobId --query "job.summary.status" --output text
    if ($status -in @("SUCCEED", "FAILED", "CANCELLED")) { break }
  }
  if ($status -ne "SUCCEED") { Write-Host "  Amplify deployment status: $status" -ForegroundColor Yellow; return $null }
  return "https://$Branch.$appId.amplifyapp.com"
}

function Try-S3Website($r) {
  # Fallback: S3 static website hosting (plain http; the voice dictation button needs https, everything else works).
  $ErrorActionPreference = "Continue"
  Step "Falling back to S3 static website hosting in $r"
  $acct = aws sts get-caller-identity --query Account --output text
  $bucket = "augur-web-$acct"
  aws s3api head-bucket --bucket $bucket 2>$null | Out-Null
  if ($LASTEXITCODE -ne 0) {
    aws s3api create-bucket --bucket $bucket --region $r --create-bucket-configuration "LocationConstraint=$r" | Out-Null
    if ($LASTEXITCODE -ne 0) { return $null }
  }
  aws s3api put-public-access-block --bucket $bucket --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=false,RestrictPublicBuckets=false" | Out-Null
  if ($LASTEXITCODE -ne 0) { return $null }
  $policy = '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":"*","Action":"s3:GetObject","Resource":"arn:aws:s3:::' + $bucket + '/*"}]}'
  $policyFile = Join-Path $PSScriptRoot "s3-policy.json"
  [System.IO.File]::WriteAllText($policyFile, $policy)
  aws s3api put-bucket-policy --bucket $bucket --policy ("file://" + ($policyFile -replace '\\', '/')) | Out-Null
  $ok = ($LASTEXITCODE -eq 0)
  Remove-Item $policyFile -ErrorAction SilentlyContinue
  if (-not $ok) { return $null }
  aws s3 website "s3://$bucket" --index-document index.html --error-document index.html | Out-Null
  aws s3 sync frontend\dist "s3://$bucket" --delete --only-show-errors | Out-Null
  if ($LASTEXITCODE -ne 0) { return $null }
  return "http://$bucket.s3-website.$r.amazonaws.com"
}

$rules = '[{"source":"</^[^.]+$|\\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp|mp3|webmanifest)$)([^.]+$)/>","target":"/index.html","status":"200"}]'
$rulesFile = Join-Path $PSScriptRoot "amplify-rules.json"
[System.IO.File]::WriteAllText($rulesFile, $rules)
$rulesUri = "file://" + ($rulesFile -replace '\\', '/')

$url = $null
foreach ($r in (@($Region, "us-east-1", "ap-southeast-1", "eu-west-1") | Select-Object -Unique)) {
  $url = @(Try-Amplify $r)[-1]
  if ($url) { break }
}
if (-not $url) { $url = @(Try-S3Website $Region)[-1] }
$ErrorActionPreference = "Stop"
Remove-Item $zip, $rulesFile -ErrorAction SilentlyContinue
if (-not $url) { Write-Host "Could not publish the frontend. Paste the output above to Claude. (Local fallback: cd frontend; npm run dev)" -ForegroundColor Red; exit 1 }

$url | Set-Content -Encoding ascii frontend-url.txt
Write-Host "`nLive at: $url" -ForegroundColor Green
