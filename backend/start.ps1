# ============================================================
# AI Business OS v2 — Single Command Startup (Windows)
# Run: .\start.ps1
# ============================================================

Write-Host ""
Write-Host "  AI Business OS v2" -ForegroundColor Cyan
Write-Host "  =================" -ForegroundColor Cyan
Write-Host ""

# ── Check Python venv ─────────────────────────────────────────
if (-not (Test-Path "venv")) {
    Write-Host "[1/4] Creating Python virtual environment..." -ForegroundColor Yellow
    python -m venv venv
}

# Activate venv
& .\venv\Scripts\Activate.ps1

# ── Install Python deps ──────────────────────────────────────
Write-Host "[2/4] Installing Python dependencies..." -ForegroundColor Yellow
pip install -r requirements.txt --quiet

# ── Build frontend if dist missing ────────────────────────────
$frontendDist = "..\frontend\dist"
if (-not (Test-Path $frontendDist)) {
    Write-Host "[3/4] Building frontend..." -ForegroundColor Yellow
    Push-Location ..\frontend
    npm install
    npm run build
    Pop-Location
} else {
    Write-Host "[3/4] Frontend already built" -ForegroundColor Green
}

# ── Start server ──────────────────────────────────────────────
Write-Host "[4/4] Starting server..." -ForegroundColor Yellow
Write-Host ""
Write-Host "  Local:   http://localhost:4000" -ForegroundColor Green
Write-Host "  LAN:     http://192.168.68.108:4000" -ForegroundColor Green
Write-Host "  API docs: http://localhost:4000/api/docs" -ForegroundColor Green
Write-Host ""

python main.py
