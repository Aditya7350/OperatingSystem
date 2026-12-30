# ============================================================
# AI Business OS — 1-Click Startup Script (Windows)
# Starts both Backend and Frontend in separate windows and opens browser
# Run: .\start.ps1
# ============================================================

$root = $PSScriptRoot

Write-Host ""
Write-Host "  🚀 Starting AI Business OS (Frontend + Backend)..." -ForegroundColor Cyan
Write-Host "  =================================================" -ForegroundColor Cyan
Write-Host "  ► Backend API:  http://localhost:4000" -ForegroundColor Yellow
Write-Host "  ► Frontend UI:  http://localhost:3000" -ForegroundColor Yellow
Write-Host ""

# 1. Start Backend in a dedicated window
Write-Host "  [1/2] Launching Backend on port 4000..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Write-Host '== Backend API (Port 4000) ==' -ForegroundColor Cyan; cd '$root\backend'; .\venv\Scripts\Activate.ps1; python main.py"

# 2. Start Frontend in a dedicated window
Write-Host "  [2/2] Launching Frontend on port 3000..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Write-Host '== Frontend UI (Port 3000) ==' -ForegroundColor Cyan; cd '$root\frontend'; npm run dev"

# 3. Wait a moment and launch the browser
Start-Sleep -Seconds 3
Write-Host ""
Write-Host "  🌐 Opening http://localhost:3000 in your browser..." -ForegroundColor Cyan
Start-Process "http://localhost:3000"

Write-Host "  ✅ Both services launched successfully!" -ForegroundColor Green
Write-Host ""
