# SehatChain AI — Frontend Requirements & Specifications

## Step 0: Product & Lifecycle Restatement

1. SehatChain AI secures Khyber Pakhtunkhwa Sehat Card insurance claims against retrospective fraud using Avalanche C-Chain tamper-evidence.
2. The platform bridges hospital claim submission, AI pre-decision forensic scoring, citizen confirmation, and human auditor adjudication.
3. System actors comprise ADMIN (manages packages and hospital identity), HOSPITAL (submits claims), AUDITOR (human final decider), and PATIENT (verifies care).
4. An autonomous AI Agent calculates risk scores and may escalate claims, but possesses zero authority to approve or reject payouts.
5. PII (citizen names, CNICs, raw diagnoses, clinical documents) is strictly barred from on-chain storage, URLs, browser storage, and telemetry.
6. Identity is preserved off-chain using HMAC-SHA256 pseudonymization (`patient_ref`, `family_ref`) and canonical SHA-256 state fingerprints.
7. Claim Lifecycle initiates at `0 NONE` and progresses to `1 SUBMITTED` upon hospital registration within pre-set package rate ceilings.
8. AI Agent evaluates claim: scores $<80$ transition state to `2 UNDER_REVIEW`; scores $\ge 80$ auto-escalate state to `5 ESCALATED`.
9. Citizens can dispute unperformed procedures via relayer, triggering immediate status escalation (`SUBMITTED`/`UNDER_REVIEW` $\rightarrow$ `ESCALATED`).
10. The lifecycle terminates strictly through human AUDITOR action, transitioning `UNDER_REVIEW` or `ESCALATED` to either `3 APPROVED` or `4 REJECTED`.

---

## Open Questions & Ambiguities

| ID | Domain | Ambiguity | Impact on Frontend | Proposed Resolution |
|---|---|---|---|---|
| OQ-01 | Backend / Auth | Session persistence vs. "JWT held in memory with refresh-on-reload compatible with future httpOnly cookie". Endpoint `/auth/me` exists, but there is no explicit `/auth/refresh` endpoint in shared context. | Reloading the browser clears memory JWT unless refreshed. | Store JWT in memory; on app mount, query `/api/auth/me` with cookie or session credential; provide a local session cache fallback during demo mode. |
| OQ-02 | Backend / API | Format of `flags` and `breakdown` in `GET /claims/{id}/analysis`. The shared context specifies JSON but does not fix the internal schema. | `FindingsPanel` needs consistent property names (`code`, `severity`, `weight`, `description`). | Establish standardized `Finding` schema in `contract.ts`: `{ code: string; severity: RiskLevel; weight: number; description: string; category?: string }`. |
| OQ-03 | Blockchain / Relayer | Gas fee sponsorship & latency for `recordPatientResponse` by relayer. | Patient portal needs to show immediate feedback without requiring a Web3 wallet. | Frontend displays optimistic update with `PENDING` state and polls `/claims/{id}/blockchain` until `CONFIRMED` or 60s timeout. |
| OQ-04 | Backend / Filtering | Allowed filter query parameters on `GET /claims`. Shared context states `?page&size&filters`. | Query string format could be `status=1` or `filters[status]=1`. | Frontend will emit standard REST params `?page=1&size=20&status=1&risk_level=HIGH&hospital_id=UUID`. |
| OQ-05 | Blockchain / Keystore | Multi-hospital wallet signing in demo mode. The backend keystore holds demo keys, but does hospital claim submission require client wallet signing or backend relayer signing? | Hospital UI submission flow complexity. | Shared context states "demo keys held by backend keystore". The frontend sends standard POST `/claims`; backend hospital keystore signs and broadcasts `registerClaim`. |

---

## Step 1: Requirements

### Functional Requirements

#### ADMIN Role
- **FR-ADM-01:** Admin must be able to view system-wide macro statistics (total claims, total PKR disbursed, risk breakdown, active hospitals) on `/admin`.
- **FR-ADM-02:** Admin must be able to view all enrolled hospitals with their on-chain wallet addresses and registration status on `/admin/hospitals`.
- **FR-ADM-03:** Admin must be able to register new hospital facilities by submitting facility name and Avalanche C-Chain wallet address (`POST /hospitals`).
- **FR-ADM-04:** Admin must be able to inspect package rate limits (Codes 101–115) and view current PKR ceilings (`GET /packages`).
- **FR-ADM-05:** Admin must be able to monitor contract and backend health status via `/admin` dashboard indicators (`GET /health`).

#### HOSPITAL Role
- **FR-HOS-01:** Hospital user must be able to view only their own hospital's submitted claims on `/hospital/claims`.
- **FR-HOS-02:** Hospital user must be able to register a new claim on `/hospital/claims/new` using CNIC digits, family head CNIC digits, package code, ICD-10 code, admit/discharge dates, PKR amount, and attached document.
- **FR-HOS-03:** Frontend must calculate SHA-256 client-side of the uploaded medical document and populate `document_hash` without transmitting the file on-chain.
- **FR-HOS-04:** Form must validate that `claim_amount_pkr` does not exceed the illustrative ceiling rate for the chosen package code prior to submission.
- **FR-HOS-05:** Form must enforce date integrity: `discharge_date >= admit_date`, formatted as ISO UTC date `YYYY-MM-DD`.
- **FR-HOS-06:** Hospital user must see immediate transaction state (`PENDING`, `CONFIRMED`, `FAILED`) with transaction hash and Avalanche explorer link upon claim creation.

#### AUDITOR Role
- **FR-AUD-01:** Auditor must have access to a prioritized audit worklist at `/auditor` sorted by risk score descending, with prominent filtering for `ESCALATED` and `UNDER_REVIEW` claims.
- **FR-AUD-02:** Auditor must be able to view deep forensic evidence on `/auditor/claims/[id]` including AI risk score, risk level badge, flagged heuristic violations, plain summary, and technical auditor summary.
- **FR-AUD-03:** Auditor must be able to view on-chain vs. database fingerprint integrity comparison with cryptographic hash match indicator.
- **FR-AUD-04:** Auditor must be able to trigger on-demand AI re-analysis (`POST /claims/{id}/analyze`).
- **FR-AUD-05:** Auditor must be able to record final decisions: `3 APPROVED`, `4 REJECTED`, or `5 ESCALATED` with a required justification text ($\ge 20$ characters) via `POST /claims/{id}/decisions`.
- **FR-AUD-06:** Frontend must enforce auditor-only decision capabilities; hospital and patient personas must have zero decision controls rendered.

#### PATIENT Role (Citizen Transparency)
- **FR-PAT-01:** Citizen must be able to access the portal at `/patient` without creating a wallet or login account.
- **FR-PAT-02:** Citizen enters 13–15 raw CNIC digits to query medical treatments billed under their record (`POST /patient/verify`).
- **FR-PAT-03:** Raw CNIC digits must be pseudonymized via backend HMAC-SHA256; raw CNIC must never be stored in `localStorage`, cookies, URL parameters, or client-side telemetry.
- **FR-PAT-04:** Citizen must see clear, plain-language Urdu/English summaries of procedures, admission dates, hospital names, and total amounts billed.
- **FR-PAT-05:** Citizen can click "Confirm Treatment" (`confirmed: true`) or "Dispute Treatment" (`confirmed: false`) via `POST /patient/respond`.
- **FR-PAT-06:** Disputing a claim must trigger visual confirmation that the claim has been immediately escalated to the Auditor General's investigation queue.
- **FR-PAT-07:** Citizen must be able to lodge structured complaints (Ghost Patient, Overbilling, Unperformed Procedure) via `POST /patient/complaints`.

#### PUBLIC VERIFIER Role
- **FR-PUB-01:** Any citizen, journalist, or auditor must be able to visit `/verify` without authentication.
- **FR-PUB-02:** Verifier enters a `claim_id` (or scans a QR code containing `claim_id`) to audit cryptographic authenticity (`POST /claims/{id}/verify`).
- **FR-PUB-03:** Verifier can provide an optional local canonical fingerprint string to test against the immutable Avalanche contract.
- **FR-PUB-04:** Interface must render a binary cryptographic verdict: `VERIFIED` (hashes match on Avalanche) or `TAMPER MISMATCH` (database has been altered post-registration).
- **FR-PUB-05:** Interface displays the complete on-chain event history (`StatusChanged`, `ClaimRegistered`, `AnalysisRecorded`, `DecisionRecorded`) parsed from blockchain events.

---

### Non-Functional Requirements

- **NFR-01 (Responsiveness):** Fully responsive layout adapting seamlessly from 360px viewport width (budget Android mobile) through 2560px 4K audit displays.
- **NFR-02 (Accessibility & Contrast - WCAG 2.1 AA):**
  - Minimum 4.5:1 text-to-background contrast ratio for normal text and 3:1 for large display elements.
  - Interactive elements feature visible 2px focus rings (`focus-visible:ring-2 focus-visible:ring-offset-2`).
  - Full keyboard navigability (Tab, Enter, Space, Escape on modals).
  - Status and risk levels must **never be conveyed by color alone**; each badge must include explicit textual labels and iconography.
  - All form inputs must have associated `<label>` tags with explicit `htmlFor` bindings and descriptive `aria-describedby` error linkages.
- **NFR-03 (Zero PII Privacy Protection):**
  - URLs must never contain patient names, CNIC, phone numbers, diagnosis text, or plain medical notes.
  - Client-side error telemetry, console logs, and browser storage (`localStorage`, `sessionStorage`) must strip all sensitive healthcare attributes.
  - Pseudonymized identifiers (`patient_ref`, `family_ref`, `document_hash`, `fingerprint`) must be truncated with user-friendly copy-to-clipboard helpers.
- **NFR-04 (Honest Blockchain State Communication):**
  - Every blockchain interaction must explicitly render one of three states: `PENDING`, `CONFIRMED`, or `FAILED`.
  - Transaction hashes must link directly to the Avalanche Fuji Explorer (`https://testnet.snowtrace.io/tx/{txHash}`).
  - Under no circumstances will a simulated or mock transaction hash be rendered without a prominent "DEMO DATA" banner.
- **NFR-05 (Performance):**
  - 75th percentile page interactive time ($T_i$) under 2.5 seconds on an average mid-tier laptop (Intel Core i5 / 8GB RAM, throttled 4G network).
  - Route bundles must be code-split; critical font resources preloaded.
- **NFR-06 (Resilience & Graceful Degradation):**
  - If the Avalanche RPC or backend node is unreachable, UI displays non-blocking ambient warning bars while keeping cached data legible.
  - Network timeouts and 5xx errors must render actionable `ErrorState` components with single-click retry triggers.

---

### Out of Scope List

1. **Hospital Wallet Key Management In Browser:** Hospital signing keys will not be managed via browser extensions (MetaMask/Core wallet) during Phase 1; keys are maintained in the backend keystore.
2. **Citizen Wallet Integration:** Patients never connect Web3 wallets; all citizen actions are relayed through backend relayer accounts.
3. **Medical Imaging / DICOM Viewer:** Medical document hashes are verified via cryptographic SHA-256; actual PACS/DICOM viewing is out of scope.
4. **Direct Fiat / Banking Payment Gateway Integration:** The registry records approvals and rejections; actual bank remittance of PKR funds to hospital accounts is handled externally.
5. **Dynamic ICD-10 Taxonomy Search:** The MVP utilizes the fixed 15 standard KP package codes (101–115); dynamic multi-thousand code ICD-10 lookup trees are out of scope.
