<<<<<<< HEAD
# SehatChain AI — Tamper-Evident Health Insurance Claims on Avalanche

**Built for the Team1 Avalanche Basecamp Hackathon (GIKI, 27–28 Nov 2026)**  
*Three developers: Frontend, Backend + AI, Blockchain*

SehatChain AI makes **Khyber Pakhtunkhwa (Pakistan) Sehat Card** health-insurance claims tamper-evident on the **Avalanche blockchain** and audits every claim with AI before a human auditor makes a final payment decision.

---

## 🎯 The Problem
The hospital that submits a claim also controls the record; internal database records can be altered retrospectively; patients never see what was billed in their name; audits find fraud years later (the Auditor General flagged **Rs28B+ irregularities**, including ghost patients, upcoding, duplicate admissions, unregistered hospitals, and volume spikes).

---

## 🛡️ Non-Negotiable Binding Rules
1. **Zero PII On-Chain:** Only IDs, package code, amount, hashes, status, and risk score. **NEVER** names, CNICs, phone numbers, diagnosis text, or medical documents (not on-chain, not in logs, not in URLs). Patient and family references are cryptographically pseudonymized using `HMAC-SHA256(PATIENT_REF_SECRET, CNIC digits)`.
2. **Auditor Supremacy:** AI may score and **ESCALATE** a claim (`SUBMITTED -> ESCALATED` on risk score $\ge 80$). **Only a human AUDITOR may APPROVE or REJECT.** The smart contract strictly enforces this via `AccessControl`.
3. **Honest State Reporting:** Never fabricate transaction hashes, test results, or ML metrics. `PENDING` and `FAILED` states are reported transparently.
4. **Synthetic Data Only:** All demo CNICs, hospital records, and claim amounts are generated purely for hackathon demonstration.

---

## 🏗️ Architecture & Technology Stack

| Layer | Technologies |
|---|---|
| **Blockchain** | Solidity `0.8.24`, Hardhat (TypeScript), OpenZeppelin `AccessControl`, Avalanche Fuji C-Chain (`chainId: 43113`), Local Hardhat Node |
| **Backend & AI** | Python 3.11, FastAPI, SQLAlchemy 2, SQLite, Pydantic v2, JWT, Pandas, Scikit-learn/XGBoost, LangGraph, Groq (summaries only), Web3.py |
| **Frontend** | Next.js 14 (App Router), TypeScript Strict, Tailwind CSS, TanStack React Query, React Hook Form + Zod, Recharts, Axios, Lucide Icons |

---

## 📐 Canonical Cryptographic Encoding

- **Claim & Hospital ID (bytes32):** `"0x" + uuid.hex.rjust(64, "0")`
- **Patient & Family Reference (hex64):** `HMAC-SHA256(PATIENT_REF_SECRET, CNIC digits)`
- **Claim Fingerprint (bytes32):** `SHA-256` of canonical JSON (sorted keys, separators `(',', ':')`, UTF-8) of:
  ```json
  {
    "claim_id": "...",
    "hospital_id": "...",
    "patient_ref": "...",
    "family_ref": "...",
    "package_code": 101,
    "diagnosis_code": "K35",
    "admit_date": "YYYY-MM-DD",
    "discharge_date": "YYYY-MM-DD",
    "claim_amount_pkr": 50000,
    "document_hash": "..."
  }
  ```
- **Analysis Hash (bytes32):** `SHA-256` of canonical JSON of stored AI analysis.
- **Reason Hash (bytes32):** `SHA-256` of `claim_id + "|" + decision + "|" + reason_text`.

---

## ⚡ Quick Start Guide

### 1. Smart Contracts & Local Blockchain
```powershell
cd blockchain
npm install
npx hardhat test      # Runs full unit test suite (7 passing tests)
npx hardhat node      # Starts local Avalanche-compatible dev node on port 8545
npx hardhat run scripts/deploy.ts --network localhost  # Deploys registry & configures package rates
```

### 2. Backend API & AI Engine
```powershell
cd backend
python -m pip install -r requirements.txt
$env:PYTHONPATH="."
python -m pytest tests/test_api.py -v   # Runs all 8 backend integration tests
python app/main.py                     # Starts FastAPI on http://127.0.0.1:8000
```
- Interactive Swagger UI: `http://127.0.0.1:8000/docs`

### 3. Next.js Frontend Dashboard
```powershell
cd frontend
npm install
npm run dev                            # Starts UI on http://localhost:3000
```

---

## 👥 Demo Personas & Credentials

| Role | Email | Password | Access / Purpose |
|---|---|---|---|
| **Auditor** | `auditor@sehatchain.gov.pk` | `Auditor@2026!` | Forensic queue, approve/reject claims, audit trail |
| **Hospital (KTH)** | `kth@sehatchain.gov.pk` | `Hospital@2026!` | Khyber Teaching Hospital claim submission portal |
| **Hospital (LRH)** | `lrh@sehatchain.gov.pk` | `Hospital@2026!` | Lady Reading Hospital claim submission portal |
| **Admin** | `admin@sehatchain.gov.pk` | `Admin@2026!` | Hospital wallet registration & package ceiling rate management |
| **Citizen (Patient)** | *No login needed* | *Direct CNIC lookup* | `1730112345671` (Appendectomy) or `1730123456782` (C-Section) |

---

## 🧪 Live Tamper Demonstration
Visit **`/demo-sandbox`** in the frontend:
1. Select a valid claim (e.g. Appendectomy billed at PKR 48,000).
2. Modify the amount to PKR 98,000 in the off-chain database.
3. Click **"Run Cryptographic Audit Check"**.
4. The system detects the SHA-256 fingerprint mismatch against Avalanche in milliseconds, invalidating the tampered record and preventing illegitimate disbursement!
=======
# sehatchainai
>>>>>>> 3bfecde5750c5ad210704e738208d5dd42377744
