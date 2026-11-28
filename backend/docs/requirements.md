# SehatChain AI — Backend & AI Requirements Specification

## Step 0: Product, Roles, Lifecycle & Trust Model Restatement

1. SehatChain AI establishes an immutable, fraud-audited ledger for Khyber Pakhtunkhwa Sehat Card insurance claims on Avalanche C-Chain.
2. The core problem is asymmetric record control: submitting hospitals edit claims retrospectively without citizen awareness, evading audit detection.
3. Trust Model: The hospital is untrusted (adversarial billing incentive); the patient is an eyewitness; the smart contract is the ultimate state arbitrator.
4. Autonomous AI agents evaluate forensic risk and may escalate (`SUBMITTED` -> `ESCALATED`), but possess strictly zero approval authority.
5. Human Auditors (`AUDITOR_ROLE`) hold exclusive legal and cryptographic authority to approve (`3 APPROVED`) or reject (`4 REJECTED`) payouts.
6. The backend acts as a privacy-preserving orchestration engine, relaying citizen disputes and scoring claims while enforcing zero PII exposure.
7. Identities are cryptographically pseudonymized: `patient_ref` and `family_ref` are generated via `HMAC-SHA256(PATIENT_REF_SECRET, CNIC digits)`.
8. Immutable state roots are preserved on Avalanche via canonical SHA-256 fingerprints across 10 deterministic medical and financial fields.
9. Claim lifecycle begins at `0 NONE` -> `1 SUBMITTED`, advances to `2 UNDER_REVIEW` (score < 80) or `5 ESCALATED` (score >= 80 or patient dispute).
10. The lifecycle terminates permanently at `3 APPROVED` or `4 REJECTED`; any attempted state transition outside this contract machine reverts.

---

## Open Questions & Ambiguities

| ID | Domain | Ambiguity | Backend Architectural Resolution |
|---|---|---|---|
| BQ-01 | Auth / Key Mgmt | Keystore management for multiple demo hospitals: Does backend maintain separate private keys per hospital or a shared hospital pool key? | Keystore service maps `hospital_id -> private_key` in a secured dictionary initialized via environment variables. For demo, `HOSPITAL_1_KEY`, `HOSPITAL_2_KEY`, etc. are loaded into memory. |
| BQ-02 | Patient Portal | Citizen verification tokens: Shared context lists table `patient_verification_tokens (hashed secret)`, but endpoint `POST /patient/verify` only takes `cnic_digits`. | `POST /patient/verify` accepts `cnic_digits`, calculates `patient_ref`, issues a signed short-lived session token (hash stored in `patient_verification_tokens`), and returns claims. Subsequent responses use this token. |
| BQ-03 | Blockchain / Idempotency | Handling duplicate transactions during Avalanche node re-org or RPC timeout: How to avoid sending duplicate nonces? | Redis/memory per-wallet nonce mutex lock with on-chain `getClaim` status verification before initiating any broadcast retry. |
| BQ-04 | AI Scoring | Discrepancy between baseline flags and ML score: If ML model predicts high risk but rule heuristics find zero violations, how is the score bounded? | Aggregation rule strictly follows the specified formula: category maxes summed and capped at 100, where ML pattern score contributes up to 30 points. |

---

## Step 1: Requirements

### Functional Requirements

#### ADMIN & System Governance Service
- **FR-ADM-01:** Admin can register a hospital by wallet address and UUID (`POST /api/hospitals`), generating `bytes32 hospitalId = 0x + uuid.hex.rjust(64, '0')` and broadcasting `registerHospital` on Avalanche.
- **FR-ADM-02:** Admin can list registered hospitals (`GET /api/hospitals`) and inspect system operational health (`GET /api/health`).
- **FR-ADM-03:** Admin can query package rates (`GET /api/packages`) and view overall fund statistics (`GET /api/dashboard/summary`).

#### HOSPITAL Service (Claim Submission)
- **FR-HOS-01:** Hospital user can submit a new claim (`POST /api/claims`) with required idempotency header `Idempotency-Key`.
- **FR-HOS-02:** Backend validates that `claim_amount_pkr <= package.rate_pkr`. If exceeded, reject immediately with `AMOUNT_EXCEEDS_PACKAGE_RATE`.
- **FR-HOS-03:** Backend validates date logic: `admit_date <= discharge_date`, formatted strictly as ISO UTC `YYYY-MM-DD`.
- **FR-HOS-04:** Backend derives `patient_ref = HMAC-SHA256(PATIENT_REF_SECRET, cnic_digits)` and `family_ref = HMAC-SHA256(PATIENT_REF_SECRET, family_digits)`. Raw CNIC is discarded from memory immediately.
- **FR-HOS-05:** Backend computes canonical JSON fingerprint:
  `SHA-256(canonical_json({admit_date, claim_amount_pkr, claim_id, diagnosis_code, discharge_date, document_hash, family_ref, hospital_id, package_code, patient_ref}))`.
- **FR-HOS-06:** Backend persists claim with status `1 SUBMITTED`, logs audit event, enqueues background task for on-chain `registerClaim`, and enqueues AI analysis pipeline.
- **FR-HOS-07:** Hospital user can only list claims where `hospital_id == current_user.hospital_id` (`GET /api/claims`).

#### AI Agent Service (Fraud Forensics)
- **FR-AI-01:** AI service automatically evaluates every submitted claim against 9 deterministic rules across 4 categories (Hospital, Duplicate, Billing, Clinical, Pattern).
- **FR-AI-02:** AI service computes ML anomaly score using trained provider-level model (normalized to 0–30).
- **FR-AI-03:** AI service aggregates risk score ($0–100$) using formula: $\min(100, \sum \text{category\_max})$.
- **FR-AI-04:** AI service determines `risk_level`: LOW ($0–29$), MEDIUM ($30–59$), HIGH ($60–79$), CRITICAL ($80–100$).
- **FR-AI-05:** If score $\ge 80$, auto-escalate status to `5 ESCALATED`. If score $< 80$, advance status to `2 UNDER_REVIEW`.
- **FR-AI-06:** AI service serializes analysis record, computes `analysisHash = SHA-256(canonical_json(analysis))`, and stores versioned record in `claim_ai_analyses`.
- **FR-AI-07:** AI service invokes backend relayer with `AGENT_ROLE` to broadcast `recordAnalysis(claimId, riskScore, analysisHash)`.
- **FR-AI-08:** AI service invokes Groq LLM explainer passing ONLY computed finding codes and values (NO PII) to produce dual summaries (`summary_en`, `summary_ur`). Fallback to local template on API timeout.

#### AUDITOR Service (Adjudication Console)
- **FR-AUD-01:** Auditor can view prioritized audit queue (`GET /api/claims?status=2,5`) sorted by `risk_score DESC`.
- **FR-AUD-02:** Auditor can view complete forensic evidence (`GET /api/claims/{id}/analysis`) and blockchain history (`GET /api/claims/{id}/blockchain`).
- **FR-AUD-03:** Auditor can submit final decision (`POST /api/claims/{id}/decisions`) with `decision in {3, 4, 5}` and `reason_text` ($\ge 20$ chars).
- **FR-AUD-04:** Backend verifies status transition validity:
  - Decisions `3 APPROVED` and `4 REJECTED` permitted ONLY from current status `2 UNDER_REVIEW` or `5 ESCALATED`.
  - Decision `5 ESCALATED` permitted from `1 SUBMITTED` or `2 UNDER_REVIEW`.
- **FR-AUD-05:** Backend computes `reasonHash = SHA-256(claim_id + "|" + decision + "|" + reason_text)`.
- **FR-AUD-06:** Backend signs and broadcasts `recordDecision(claimId, decision, reasonHash)` using `AUDITOR_ROLE` wallet key.

#### PATIENT Service (Citizen Relayer)
- **FR-PAT-01:** Patient queries treatment history by CNIC (`POST /api/patient/verify`). Backend calculates `patient_ref` and queries claims matching that pseudonym.
- **FR-PAT-02:** Return pseudonymized citizen cards with plain summaries. Raw hospital notes and internal diagnosis codes are sanitized.
- **FR-PAT-03:** Patient submits response (`POST /api/patient/respond`) with `confirmed: boolean`.
- **FR-PAT-04:** If `confirmed == false`, claim status immediately escalates to `5 ESCALATED`.
- **FR-PAT-05:** Backend relayer account (`RELAYER_ROLE`) signs and broadcasts `recordPatientResponse(claimId, confirmed)` on Avalanche C-Chain.
- **FR-PAT-06:** Patient can lodge structured complaints (`POST /api/patient/complaints`), recording complaint type and automatically escalating unresolved claims.

#### PUBLIC VERIFIER Service
- **FR-PUB-01:** Verifier queries claim cryptographic integrity (`POST /api/claims/{id}/verify`).
- **FR-PUB-02:** Backend recomputes canonical JSON fingerprint from current database fields, queries `verifyClaim(claimId, fingerprint)` on Avalanche C-Chain contract, and returns match verdict.
- **FR-PUB-03:** Returns on-chain state, transaction logs, and cryptographic hashes without exposing patient identity.

---

### Non-Functional Requirements

- **NFR-PERF-01 (Latency):** $p95 < 300\text{ms}$ for all non-blockchain REST endpoints under a load of 100 concurrent requests.
- **NFR-IDEM-02 (Idempotency):** `POST /api/claims` enforces idempotency via HTTP header `Idempotency-Key` (UUIDv4). Replaying the same key returns cached response without duplicate database or blockchain operations.
- **NFR-TIME-03 (Time Standard):** All timestamps are strictly UTC ISO-8601 strings (`YYYY-MM-DDTHH:MM:SS.sssZ`). Database stores UTC datetime.
- **NFR-DATA-04 (Primary Keys):** All database primary keys are UUIDv4 strings.
- **NFR-LOG-05 (Structured Logging):** Logs are emitted as structured JSON including `timestamp`, `level`, `request_id`, `method`, `path`, `status_code`, and `duration_ms`. Zero PII (CNICs, names, diagnosis text, patient tokens) permitted in logs.
- **NFR-SEC-06 (Secrets Management):** Zero hardcoded private keys or secrets. All keys (`JWT_SECRET`, `PATIENT_REF_SECRET`, `ADMIN_PRIVATE_KEY`, `AUDITOR_PRIVATE_KEY`, `AGENT_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY`, `GROQ_API_KEY`) loaded strictly from environment variables.
- **NFR-CRYP-07 (Deterministic Fingerprinting):** Canonical JSON sorting (`sort_keys=True`, `separators=(",", ":")`, UTF-8 encoded) ensures 100% deterministic cryptographic hashing across all languages and operating systems.
- **NFR-RESIL-08 (RPC Graceful Degradation):** If Avalanche RPC is unreachable or fails:
  1. Claim is safely persisted in SQLite with blockchain transaction status `PENDING`.
  2. Transaction is queued in a persistent retry worker.
  3. API response indicates honest state: `{"blockchain_status": "PENDING"}` without fabricating a fake transaction hash.

---

## Step 9: Threat Model & Security Controls

| Threat ID | Threat Vector | Target Component | Impact | Architectural Security Control |
|---|---|---|---|---|
| **T-01** | Credential Stuffing & Brute Force | `POST /api/auth/login` | Account takeover of hospital or auditor credentials | Rate limiting per IP/email (max 5 failed attempts per 15 min via memory bucket). Passwords salted and hashed with `bcrypt` (work factor 12). |
| **T-02** | Insecure Direct Object References (IDOR) | `GET /api/claims`, `GET /api/claims/{id}` | Rogue hospital inspects competitor billing records | Mandatory JWT role-scoping: Hospital users automatically constrained to `hospital_id == user.hospital_id` at SQL query level. Auditors constrained by role checks. |
| **T-03** | Patient Ref Secret Brute Force | `patient_ref = HMAC-SHA256(secret, cnic)` | De-anonymizing citizen healthcare history | `PATIENT_REF_SECRET` minimum 256 bits entropy. Key rotation supported. HMAC prevents rainbow table attacks on the 13-digit CNIC integer space ($10^{13}$). |
| **T-04** | PII Leakage in URLs, Logs, or AI Payloads | Logging subsystem, Groq LLM API, Avalanche RPC | HIPAA / KP Data Privacy violation | Strict data boundary middleware: Filter intercepts outgoing logs and sanitizes regex matching CNIC patterns (`\d{5}-\d{7}-\d{1}`). Groq payload contains ONLY categorical finding codes and numerical weights. Zero names or clinical text sent to external APIs. |
| **T-05** | Replayed / Duplicate Claim Submission | `POST /api/claims` | Double billing fraud by rogue hospital | Enforce `Idempotency-Key` header with SQLite cache table. Smart contract reinforces duplicate prevention on-chain: `if (claims[claimId].status != STATUS_NONE) revert ClaimAlreadyExists()`. |
| **T-06** | Keystore Private Key Leakage | Backend signing keys | Unauthorized on-chain approvals or claim registrations | Signing keys stored in environment variables, loaded into memory at startup. Raw keys never logged or returned over API. Auditor wallet key isolated to auditor role execution path. |
| **T-07** | Tampering with Stored AI Analyses | `claim_ai_analyses` table | Hospital alters risk score to bypass audit | Versioned rows (`version: 1, 2, ...`). Each version contains `analysis_hash = SHA-256(canonical_json(analysis))`. Smart contract stores on-chain `analysisHash`. Any off-chain edit is immediately detectable. |
