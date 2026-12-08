# Tripsyc one-click setup + start (Windows PowerShell). Run via START-TRIPSYC.bat
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$backend = Join-Path $PSScriptRoot "backend"
$envFile = Join-Path $backend ".env"

function Fail($msg) { Write-Host "`nERROR: $msg" -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail "Node.js is not installed. Install it from https://nodejs.org (LTS), then run this again." }

# 1. Create backend\.env with a random local DB password (only the first time)
if (-not (Test-Path $envFile)) {
  $pw = -join ((48..57) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ })
  $text = Get-Content (Join-Path $backend ".env.example") -Raw
  $text = $text.Replace("replace-with-a-local-password", $pw)
  Set-Content -Path $envFile -Value $text -NoNewline
  Write-Host "Created backend\.env" -ForegroundColor Green
}

# 2. Start PostgreSQL with Docker
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  Fail "Docker is not installed. Install Docker Desktop (https://www.docker.com/products/docker-desktop), open it, wait until it says 'running', then run this again. (Or install PostgreSQL yourself and put its details in DATABASE_URL in backend\.env.)"
}
docker info *> $null
if ($LASTEXITCODE -ne 0) { Fail "Docker Desktop is installed but not running. Open Docker Desktop, wait until it is running, then run this again." }

Write-Host "Starting database..." -ForegroundColor Cyan
docker compose --env-file "$envFile" up -d db
if ($LASTEXITCODE -ne 0) { Fail "Could not start the database container." }

Write-Host "Waiting for database to be ready..." -ForegroundColor Cyan
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  $status = docker inspect --format "{{.State.Health.Status}}" (docker compose --env-file "$envFile" ps -q db) 2>$null
  if ($status -eq "healthy") { $ready = $true; break }
  Start-Sleep -Seconds 2
}
if (-not $ready) { Fail "Database did not become ready. If you changed the password in backend\.env after first start, run: docker compose --env-file backend\.env down -v   and try again." }

# 3. Install packages, create tables, seed data
Set-Location $backend
Write-Host "Installing packages..." -ForegroundColor Cyan
npm install; if ($LASTEXITCODE -ne 0) { Fail "npm install failed." }
npx prisma generate; if ($LASTEXITCODE -ne 0) { Fail "prisma generate failed." }
npx prisma migrate deploy; if ($LASTEXITCODE -ne 0) { Fail "Database migration failed. Check DATABASE_URL in backend\.env." }
npm run db:seed; if ($LASTEXITCODE -ne 0) { Fail "Seeding failed." }

# 4. Start server and open the browser
Write-Host "`nStarting Tripsyc at http://localhost:5000  (close this window to stop it)" -ForegroundColor Green
Start-Process "http://localhost:5000/login.html"
npm start
Read-Host "Server stopped. Press Enter to close"
