# SehatChain AI — Demo-Laptop Setup & Runbook

## 1. Prerequisites
- **Node.js:** `20 LTS` (see `.nvmrc` in root, `frontend/`, and `blockchain/`).
- **Python:** `3.11+` (`pip install -r backend/requirements.txt`).
- **Ports Required:** `8545` (Hardhat EVM), `8000` (FastAPI), `3000` (Next.js).

---

## 2. Exact Start Order (Local Full-Stack Mode, < 2 Minutes)

### Step 1: Start Local Blockchain & Deploy (`Port 8545`)
```bash
# Terminal 1
cd blockchain
npm install
npx hardhat node
```
```bash
# Terminal 2
cd blockchain
npm run deploy:local
npm run check:local
```
Outputs `blockchain/deployments/localhost.json` (`0x5FbDB2315678afecb367f032d93F642f64180aa3`) and `blockchain/abi/SehatChainRegistry.json`.

### Step 2: Configure & Start Backend (`Port 8000`)
Ensure `backend/.env` has:
```env
WORKFLOW_ENGINE=langgraph
CHAIN_PROFILE=local
DEMO_MODE=true
DATABASE_URL=sqlite:///./sehatchain.db
JWT_SECRET=sehatchain-demo-jwt-secret-key-32bytes-2026
PATIENT_REF_SECRET=sehatchain-patient-ref-hmac-secret-2026
RPC_URL=http://127.0.0.1:8545
CHAIN_ID=31337
CONTRACT_ADDRESS=0x5FbDB2315678afecb367f032d93F642f64180aa3
ABI_PATH=../blockchain/abi/SehatChainRegistry.json
HOSPITAL_KEYS_JSON=./hospital_keys.json
FRONTEND_ORIGIN=http://localhost:3000
```
Start backend:
```bash
# Terminal 3
cd backend
python scripts/preflight.py --profile local
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Step 3: Start Frontend (`Port 3000`)
Set `frontend/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api
NEXT_PUBLIC_USE_MOCKS=false
NEXT_PUBLIC_EXPLORER_URL=https://testnet.snowtrace.io
NEXT_PUBLIC_CHAIN_ID=31337
```
Start frontend:
```bash
# Terminal 4
cd frontend
npm install
npm run dev
```

---

## 3. Reset & Demo Scripts
- **Reset DB + Reseed (when `DEMO_MODE=true`):**
  `POST /api/admin/demo/reset` (as `ADMIN`), or run `python backend/scripts/run_demo.py --profile local`.
- **Tamper Demo:**
  `python backend/scripts/tamper_demo.py --claim-ref SC-2026-000101`
- **Avalanche Fuji Fallback:**
  If venue Wi-Fi or Fuji RPC fails, switch `CHAIN_PROFILE=local` in `backend/.env`, run Step 1 + Step 2 above, and restart `uvicorn`.
