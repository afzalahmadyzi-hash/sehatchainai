# SehatChain AI Development Launch Script
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Starting SehatChain AI (Avalanche + FastAPI + Next.js)  " -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Compile & Deploy Blockchain
Write-Host "`n[1/3] Compiling Smart Contracts..." -ForegroundColor Yellow
Set-Location "F:\GIKI Hackthon\blockchain"
npx.cmd hardhat compile

# 2. Check Python & SQLite Database
Write-Host "`n[2/3] Initializing Backend & Seed Data..." -ForegroundColor Yellow
Set-Location "F:\GIKI Hackthon\backend"
$env:PYTHONPATH="."
python -c "from app.core.database import Base, engine, SessionLocal; from app.services.seed_data import seed_database; Base.metadata.create_all(bind=engine); db = SessionLocal(); seed_database(db); db.close(); print('Database schema and seed records ready.')"

Write-Host "`n==========================================================" -ForegroundColor Cyan
Write-Host "SehatChain AI is ready to run!" -ForegroundColor Green
Write-Host "To start services:" -ForegroundColor White
Write-Host "  1. Backend API:  cd backend; python app/main.py (Port 8000)" -ForegroundColor White
Write-Host "  2. Frontend UI:  cd frontend; npm run dev (Port 3000)" -ForegroundColor White
Write-Host "  3. Local Chain:  cd blockchain; npx hardhat node (Port 8545)" -ForegroundColor White
Write-Host "==========================================================" -ForegroundColor Cyan
