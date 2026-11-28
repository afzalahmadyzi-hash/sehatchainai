=== SEHATCHAIN AI — SHARED PROJECT CONTEXT (BINDING) ===

PRODUCT
SehatChain AI makes Khyber Pakhtunkhwa (Pakistan) Sehat Card health-insurance claims tamper-evident on the
Avalanche blockchain and audits every claim with AI before a human auditor decides. Built for the Team1
Avalanche Basecamp Hackathon (GIKI, 27–28 Nov 2026). Three developers: Frontend, Backend+AI, Blockchain.

PROBLEM
The hospital that submits a claim also controls the record; records can be edited; patients never see what
was billed in their name; audits find fraud years later (Auditor General flagged Rs28B+ irregularities;
ghost patients, upcoding, duplicate admissions, unregistered hospitals, volume spikes).

NON-NEGOTIABLE RULES
1. On-chain: only IDs, package code, amount, hashes, status, risk score. NEVER names, CNIC, phone,
   diagnosis text or documents (not on-chain, not in logs, not in URLs).
2. AI may score and ESCALATE a claim. Only a human AUDITOR may APPROVE or REJECT. The contract enforces this.
3. Never fabricate a transaction hash, test result or ML metric. PENDING/FAILED states are shown honestly.
4. Synthetic data only.
5. Everything below is binding. If something is missing or wrong, list it under "Open questions" —
   do not invent fields, statuses, endpoints or encodings.

STACK
Frontend: Next.js 14 (App Router), TypeScript strict, Tailwind, React Query, React Hook Form + Zod, Recharts, Axios.
Backend: Python 3.11, FastAPI, SQLAlchemy 2, SQLite, Pydantic v2, JWT, pandas, scikit-learn/XGBoost,
LangGraph, Groq (summaries only), Web3.py.
Blockchain: Solidity 0.8.24, Hardhat (TypeScript), OpenZeppelin AccessControl; local Hardhat node for dev,
Avalanche Fuji C-Chain (chainId 43113, RPC https://api.avax-test.network/ext/bc/C/rpc) for the demo.

CLAIM FIELDS
claim_id UUIDv4 | claim_ref "SC-2026-000123" | hospital_id UUID | patient_ref hex64 = HMAC-SHA256(
PATIENT_REF_SECRET, CNIC digits) | family_ref hex64 (same method) | package_code int 101–115 |
diagnosis_code ICD-10 | procedure_details text (off-chain) | admit_date, discharge_date YYYY-MM-DD (UTC) |
claim_amount_pkr int (whole rupees) | document_hash hex64 SHA-256 | status | risk_score int 0–100 |
risk_level | fingerprint hex64 | patient_confirmed bool/null

STATUSES (same codes in app and chain)
0 NONE | 1 SUBMITTED | 2 UNDER_REVIEW | 3 APPROVED | 4 REJECTED | 5 ESCALATED
Transitions: SUBMITTED -> UNDER_REVIEW (AI score < 80) | SUBMITTED -> ESCALATED (AI score >= 80) |
SUBMITTED/UNDER_REVIEW -> ESCALATED (patient dispute or auditor) | UNDER_REVIEW/ESCALATED -> APPROVED or
REJECTED (auditor only). Anything else is invalid.
Risk levels: LOW 0–29, MEDIUM 30–59, HIGH 60–79, CRITICAL 80–100.

ROLES
ADMIN (deployer wallet, DEFAULT_ADMIN_ROLE) | HOSPITAL (one wallet per demo hospital, HOSPITAL_ROLE; demo
keys held by backend keystore) | AUDITOR (AUDITOR_ROLE) | PATIENT (no wallet; backend relayer with
RELAYER_ROLE submits responses) | AI agent service (AGENT_ROLE: recordAnalysis only).

ENCODING
claimId/hospitalId bytes32 = "0x" + uuid.hex.rjust(64, "0")
fingerprint bytes32 = SHA-256 of canonical JSON (sorted keys, separators (",",":"), UTF-8) of:
claim_id, hospital_id, patient_ref, family_ref, package_code, diagnosis_code, admit_date, discharge_date,
claim_amount_pkr, document_hash
analysisHash = SHA-256 of canonical JSON of the stored analysis
reasonHash = SHA-256 of claim_id + "|" + decision + "|" + reason_text

CONTRACT INTERFACE — SehatChainRegistry
registerHospital(address wallet, bytes32 hospitalId)                      [admin]
setPackageRate(uint16 code, uint256 ratePkr)                              [admin]
registerClaim(bytes32 claimId, uint16 packageCode, uint256 amountPkr, bytes32 fingerprint) [hospital]
  -> SUBMITTED; reverts on duplicate, zero id/fingerprint, unknown package, amount > rate
recordAnalysis(bytes32 claimId, uint8 riskScore, bytes32 analysisHash)    [agent]
recordPatientResponse(bytes32 claimId, bool confirmed)                    [relayer] false -> ESCALATED
recordDecision(bytes32 claimId, uint8 decision, bytes32 reasonHash)       [auditor] decision in {3,4,5}
verifyClaim(bytes32 claimId, bytes32 fingerprint) view returns (bool)
getClaim(bytes32 claimId) view
Events: HospitalRegistered, ClaimRegistered, AnalysisRecorded, PatientResponded, DecisionRecorded,
StatusChanged(claimId, from, to). History is read from events (no arrays in storage).

DATABASE (SQLite)
users, hospitals, packages, patients (pseudonymous), claims, claim_ai_analyses (versioned),
claim_audit_logs, blockchain_transactions (PENDING/CONFIRMED/FAILED), patient_verification_tokens
(hashed secret), patient_complaints.

API (prefix /api; envelope {"data":..., "meta":...} or {"error":{"code","message"}}; lists ?page&size&filters)
POST /auth/login | GET /auth/me | GET,POST /hospitals | GET /packages | POST,GET /claims |
GET /claims/{id} | POST /claims/{id}/analyze | GET /claims/{id}/analysis | POST /claims/{id}/decisions |
POST /claims/{id}/verify | GET /claims/{id}/blockchain | POST /patient/verify | POST /patient/respond |
POST /patient/complaints | GET /dashboard/summary | GET /health

PACKAGES (rates illustrative)
101 Appendectomy K35 | 102 Cholecystectomy K80 | 103 C-section O82 | 104 Normal delivery O80 |
105 Cataract H25 | 106 Angioplasty I21 | 107 Hernia repair K40 | 108 Tonsillectomy J35 |
109 Knee replacement M17 | 110 Dialysis N18 | 111 Fracture fixation S72 | 112 Hysterectomy N85 |
113 Kidney stone PCNL N20 | 114 Pneumonia J18 | 115 Dengue A90

REPO
SehatChain-AI/{frontend, backend, blockchain, docs}. Save this context verbatim as docs/shared-contract.md
if it does not exist yet.
=== END SHARED CONTEXT ===
