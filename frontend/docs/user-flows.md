# SehatChain AI — User Flows & Interaction Models

## Role-by-Role User Flows

### 1. ADMIN Flow: System Governance & Hospital Onboarding

#### Happy Path
1. Admin navigates to `/login` and provides administrative credentials (`admin@sehatchain.gov.pk`).
2. Authentication succeeds; in-memory JWT received; redirected to `/admin` dashboard.
3. System fetches `/api/dashboard/summary`, `/api/packages`, `/api/hospitals`, and `/api/health`.
4. Admin reviews aggregate metrics (total claims, total PKR disbursed, risk distribution, blockchain health).
5. Admin clicks **"Enrolled Hospitals"** (`/admin/hospitals`), reviews active hospital list, and clicks **"Enroll New Hospital"**.
6. Modal opens; Admin inputs hospital name ("Lady Reading Hospital - MTI") and valid Avalanche C-Chain address (`0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`).
7. Admin submits form; frontend issues `POST /api/hospitals`.
8. UI shows `PENDING` state with an optimistic entry.
9. Backend broadcasts `registerHospital(wallet, hospitalId)` on-chain via deployer admin wallet.
10. Transaction confirms (`CONFIRMED`); table updates with badge `ACTIVE` and explorer link.

#### Error Paths
- **Validation Error:** Wallet address does not match regex `^0x[a-fA-F0-9]{40}$`. Inline error: *"Please provide a valid 42-character Avalanche hex address."* Form submission blocked.
- **401 Unauthorized:** Session expired or token invalid. Axios interceptor catches 401, clears auth memory, renders toast: *"Session expired. Please log in again."*, and redirects to `/login`.
- **403 Forbidden:** Non-admin user attempts navigating to `/admin`. Role guard intercepts, blocks route transition, renders access-denied state with button *"Return to Authorized Workspace"*.
- **Network Failure:** Backend API down. `ErrorState` rendered with *"Unable to connect to governance API"* and a *"Retry Connection"* button.
- **Tx Stuck PENDING > 60s:** Avalanche node network congestion. The transaction monitor transitions status from yellow `PENDING` to amber `SLOW CONFIRMATION` with text: *"Transaction broadcasted but awaiting block inclusion. Check Explorer."* Link to Snowtrace provided.
- **Tx FAILED / Revert:** Wallet already registered or contract revert. System displays toast and card with red badge `FAILED` and error reason extracted from `error_message`.

```mermaid
flowchart TD
    A["Admin Visits /login"] --> B["Submit Credentials"]
    B -->|401 Failure| B1["Show Invalid Credentials Toast"]
    B -->|Success| C["Navigate to /admin Dashboard"]
    C --> D["View Metrics & System Health"]
    D --> E["Navigate to /admin/hospitals"]
    E --> F["Open Enroll Hospital Modal"]
    F --> G["Enter Name & Avalanche Wallet"]
    G -->|Invalid Address| G1["Inline Validation Error"]
    G -->|Valid Form| H["Submit POST /hospitals"]
    H -->|Network Error| H1["Show Retryable Error Banner"]
    H -->|Success| I["Display Status: PENDING"]
    I --> J{"Poll Tx Status (Max 60s)"}
    J -->|Confirmed| K["Badge: CONFIRMED + Explorer Link"]
    J -->|Reverted / Failed| L["Badge: FAILED + Error Message"]
    J -->|> 60s Elapsed| M["Badge: SLOW CONFIRMATION + Manual Explorer Check"]
```

---

### 2. HOSPITAL Flow: Pre-Validation & Claim Registration

#### Happy Path
1. Hospital billing officer logs in at `/login` (`kth@sehatchain.gov.pk`).
2. Redirected to `/hospital/claims` showing hospital-filtered claims queue.
3. User clicks **"Submit New Claim"** navigating to `/hospital/claims/new`.
4. Form loads package list from `/api/packages`.
5. User enters citizen CNIC digits (`17301-1234567-1`) and family head CNIC (`17301-9876543-1`).
6. User selects package **"101 - Appendectomy"**. The form displays illustrative ceiling cap: `PKR 60,000`.
7. User inputs diagnosis code (`K35`), admission date (`2026-11-20`), discharge date (`2026-11-23`), amount (`PKR 48,000`), and medical procedure notes.
8. User selects medical discharge summary PDF; frontend client-side calculates SHA-256 hash using the Web Crypto API.
9. User clicks **"Register Claim on Avalanche"**.
10. Frontend verifies all constraints (`claim_amount <= package_rate`, `discharge >= admit`).
11. `POST /api/claims` is dispatched.
12. Backend hospital keystore signs `registerClaim(claimId, packageCode, amountPkr, fingerprint)`.
13. Status initialized to `1 SUBMITTED`.
14. Background AI analysis triggers automatically (`POST /claims/{id}/analyze`).
15. If risk score $<80$, status shifts to `2 UNDER_REVIEW`. User redirected to `/claims/{id}` with timeline.

#### Error Paths
- **Contract Revert (AmountAboveRate):** User inputs `PKR 75,000` for Appendectomy (cap `PKR 60,000`). Client-side validation triggers an immediate red callout: *"Amount exceeds package ceiling of PKR 60,000. Smart contract will revert."* Submit button disabled. If bypassed, API returns 400 with code `AMOUNT_EXCEEDS_PACKAGE_RATE`; UI renders clear error dialog explaining the contract ceiling.
- **Date Chronology Error:** Discharge date selected before admission date. Inline validation: *"Discharge date cannot precede admission date."*
- **Network Failure:** Offline or backend unreachable. Submission modal shows *"Network error. Your claim draft is preserved locally."* Form data remains intact.
- **Transaction Failed on Chain:** Duplicate claim ID or non-registered hospital wallet. Backend sets tx status to `FAILED`. UI highlights claim with red indicator: *"On-chain registration failed: Hospital wallet unauthorized."*

```mermaid
flowchart TD
    H1["Hospital User at /hospital/claims"] --> H2["Click Submit New Claim"]
    H2 --> H3["Load Packages (GET /packages)"]
    H3 --> H4["Fill Claim Form & Upload PDF"]
    H4 --> H5["Compute SHA-256 Client-Side"]
    H5 --> H6{"Validate Rules Client-Side"}
    H6 -->|Amount > Ceiling| H6A["Block Submission: Exceeds Package Rate"]
    H6 -->|Discharge < Admit| H6B["Block Submission: Chronology Error"]
    H6 -->|Valid Form| H7["Dispatch POST /claims"]
    H7 -->|400 Revert| H7A["Show Contract Revert Dialog"]
    H7 -->|200 Success| H8["Claim Status: 1 SUBMITTED (Tx PENDING)"]
    H8 --> H9["Trigger AI Analysis (POST /claims/id/analyze)"]
    H9 --> H10{"AI Risk Score >= 80?"}
    H10 -->|Yes (Score >= 80)| H11["Status Auto-Escalated: 5 ESCALATED"]
    H10 -->|No (Score < 80)| H12["Status Advanced: 2 UNDER_REVIEW"]
```

---

### 3. AUDITOR Flow: Forensic Investigation & Final Decision

#### Happy Path
1. Human auditor logs in at `/login` (`auditor@sehatchain.gov.pk`).
2. Redirected to `/auditor` with prioritized audit queue.
3. Auditor sorts by **Risk Score (Highest First)**; filters for `Status: ESCALATED`.
4. Auditor clicks target claim (`SC-2026-000102`, C-Section billed at PKR 95,000 vs. cap PKR 55,000).
5. Navigates to `/auditor/claims/[id]`.
6. Interface fetches claim details, AI analysis (`GET /claims/{id}/analysis`), and on-chain record (`GET /claims/{id}/blockchain`).
7. Forensic findings panel displays triggered heuristic flags:
   - `EXCEEDS_PACKAGE_CAP` (Weight +50)
   - `SAME_DAY_MAJOR_SURGERY` (Weight +35)
   - `GHOST_PATIENT_SIMULTANEOUS_HOSPITAL` (Weight +70)
8. Auditor inspects plain citizen summary and technical forensic breakdown.
9. Auditor clicks **"Verify On-Chain"**; system confirms cryptographic hash match with Avalanche contract.
10. In the **Human Auditor Decision Panel**, auditor selects **"Reject Claim (4)"**.
11. Auditor writes detailed forensic finding ($\ge 20$ characters): *"Audit reveals patient was simultaneously billed at another facility. Physical bed check failed."*
12. Confirmation modal appears: *"You are committing a permanent on-chain rejection with reason hash."*
13. Auditor confirms. `POST /api/claims/{id}/decisions` dispatched with `decision: 4` and reason text.
14. Backend auditor keystore executes `recordDecision(claimId, 4, reasonHash)`.
15. Claim status updates to `4 REJECTED`; transaction logged with explorer link; decision controls disabled permanently.

#### Error Paths
- **Invalid Status Transition:** Auditor attempts to approve a claim that is in `1 SUBMITTED` before AI scoring. Contract reverts with `InvalidStatusTransition`. UI catches error: *"Claim must complete AI forensic scoring before auditor adjudication."*
- **Reason Too Short:** Auditor enters 10 characters. Form validation message: *"Auditor justification must be at least 20 characters for on-chain auditability."*
- **403 Unauthorized:** Non-auditor tries to submit decision. API returns 403 `FORBIDDEN`. UI notifies: *"Unauthorized: Only certified auditors hold AUDITOR_ROLE on Avalanche."*
- **Tx Stuck PENDING > 60s:** Transaction status displays ongoing timer: *"Broadcasting decision to Avalanche... 62s elapsed. Check Snowtrace explorer."*

```mermaid
flowchart TD
    AU1["Auditor Logs In -> /auditor"] --> AU2["View Prioritized Risk Queue"]
    AU2 --> AU3["Filter: ESCALATED & High Risk"]
    AU3 --> AU4["Select Claim -> /auditor/claims/id"]
    AU4 --> AU5["Inspect AI Findings & Summaries"]
    AU5 --> AU6["Run Verify On-Chain"]
    AU6 -->|Mismatch| AU6A["Flag Cryptographic Tampering"]
    AU6 -->|Match| AU7["Open Decision Form"]
    AU7 --> AU8["Select Decision: 3 APPROVED / 4 REJECTED / 5 ESCALATED"]
    AU8 --> AU9["Input Reason Text (>= 20 chars)"]
    AU9 -->|Reason < 20 chars| AU9A["Validation Error: Detailed Reason Required"]
    AU9 -->|Valid Form| AU10["Submit POST /claims/id/decisions"]
    AU10 -->|Tx Confirmed| AU11["Status Updated On-Chain (3/4/5) + Audit Log Logged"]
```

---

### 4. PATIENT Flow: Citizen Verification & Fraud Reporting

#### Happy Path
1. Citizen opens `/patient` on mobile or desktop (no login, no wallet).
2. Citizen enters 13-digit CNIC (`1730112345671`) and clicks **"Lookup My Claims"**.
3. Frontend dispatches `POST /api/patient/verify`. Backend computes `patient_ref = HMAC-SHA256(secret, cnic)` and returns all claims for this citizen.
4. Citizen views card list showing: procedure name, hospital, admission dates, billed amount, and plain Urdu/English summary.
5. Citizen recognizes legitimate treatment and clicks **"Yes, I Received This Treatment"**.
6. System sends `POST /api/patient/respond` (`confirmed: true`). Relayer broadcasts response on Avalanche. Confirmation toast rendered.
7. *Alternate Path (Dispute):* Citizen notices an unauthorized C-Section for PKR 95,000 on a date they were never hospitalized.
8. Citizen clicks **"No, Dispute / Fake Claim"**.
9. System sends `POST /api/patient/respond` (`confirmed: false`).
10. Relayer broadcasts response on Avalanche; status immediately transitions from `SUBMITTED`/`UNDER_REVIEW` to `5 ESCALATED`.
11. UI renders visual reassurance: *"Your dispute has been recorded. This claim has been ESCALATED to the Auditor General's investigation unit."*
12. Citizen clicks **"File Complaint"**, selects complaint type (`GHOST_PATIENT`), provides brief statement, and receives official complaint reference.

#### Error Paths
- **Invalid CNIC Format:** User types 10 digits. Inline validation: *"Please enter a valid 13-digit CNIC (e.g. 1730112345671)."*
- **No Records Found (404 / Empty):** Citizen enters valid CNIC with zero hospital admissions. UI renders clean `EmptyState`: *"No Sehat Card claims have been billed under this CNIC."*
- **Relayer Network Failure:** Relayer submission fails. System retains dispute locally and shows: *"Dispute recorded locally; syncing with Avalanche relayer."*

```mermaid
flowchart TD
    P1["Citizen Visits /patient"] --> P2["Enter 13-digit CNIC"]
    P2 -->|Invalid Format| P2A["Format Validation Error"]
    P2 -->|Valid Format| P3["Submit POST /patient/verify"]
    P3 -->|Empty Result| P3A["Display EmptyState: No Claims Billed"]
    P3 -->|Claims Found| P4["Render Citizen Claim Cards with Plain Summaries"]
    P4 --> P5{"Citizen Action"}
    P5 -->|Confirm Care| P6["POST /patient/respond (confirmed: true)"]
    P6 --> P6A["Status Confirmed; Relayer Broadcasts to Chain"]
    P5 -->|Dispute Care| P7["POST /patient/respond (confirmed: false)"]
    P7 --> P7A["Status Auto-Escalated to 5 ESCALATED on Avalanche"]
    P7A --> P8["Optional: Submit Structured Complaint (POST /patient/complaints)"]
```

---

### 5. PUBLIC VERIFIER Flow: Independent Cryptographic Audit

#### Happy Path
1. Verifier visits `/verify` without authentication.
2. Verifier inputs a UUID `claim_id` (or scans a QR code from a printed medical receipt).
3. Verifier clicks **"Audit On-Chain Authenticity"**.
4. System executes `POST /api/claims/{id}/verify`.
5. Frontend compares:
   - Stored database fingerprint (`fingerprint`)
   - Recomputed fingerprint from current off-chain fields
   - Avalanche on-chain state via `verifyClaim(claimId, fingerprint)`
6. When both match: UI renders green banner **"VERIFIED ON AVALANCHE FUJI"** with block timestamp, transaction hash, and zero PII displayed.
7. System displays chronological audit log reconstructed exclusively from on-chain events (`StatusChanged`, `AnalysisRecorded`, `DecisionRecorded`).

#### Error Paths
- **Cryptographic Mismatch (Tamper Detected):** Database record was manipulated off-chain. Recomputed hash differs from the Avalanche contract. UI renders striking red alert: **"TAMPER DETECTED: Local database differs from immutable Avalanche record."** Side-by-side hash diff rendered.
- **Claim Not Found (404):** Non-existent claim UUID. Error UI: *"No record found for this identifier. Verify the claim ID."*

```mermaid
flowchart TD
    V1["Verifier Visits /verify"] --> V2["Enter Claim ID / Scan QR"]
    V2 --> V3["Submit POST /claims/id/verify"]
    V3 -->|Claim Not Found| V3A["Show 404 Claim Not Found State"]
    V3 -->|Claim Found| V4{"Fingerprint Match Check"}
    V4 -->|Hashes Match| V5["Banner: VERIFIED ON AVALANCHE FUJI"]
    V4 -->|Hashes Differ| V6["Banner: TAMPER MISMATCH DETECTED"]
    V5 --> V7["Render On-Chain Event Timeline (StatusChanged, Decisions)"]
    V6 --> V7
```

---

## The 7-Step Hackathon Demonstration Journey

| Step | Action & Persona | UI Screen | Target Data / Inputs | Expected State & Verification |
|---|---|---|---|---|
| **1. Clean Claim Submission** | Hospital User (`kth`) submits standard appendectomy | `/hospital/claims/new` | Pkg 101, PKR 48,000 (below PKR 60,000 cap), 3-day admission | Claim created as `1 SUBMITTED`. AI scores 15/100 (`LOW` risk), automatically advancing status to `2 UNDER_REVIEW`. Fingerprint registered on Avalanche. |
| **2. Rate Ceiling Revert** | Hospital User attempts upcoded C-Section | `/hospital/claims/new` | Pkg 103 (C-Section, ceiling PKR 55,000), Amount PKR 95,000 | Frontend blocks submission with ceiling warning. If forced, smart contract reverts with `AmountExceedsPackageRate`. Zero state change. |
| **3. Volume-Spike Escalation** | Automated batch claim or high-frequency submission | `/hospital/claims` & `/auditor` | Claim with duplicate patient on same day | AI agent detects heuristic flags (`DUPLICATE_CLAIM_SAME_DAY`, score 95/100). Status auto-escalates to `5 ESCALATED`. |
| **4. Citizen Dispute** | Patient verifies care via CNIC portal | `/patient` | CNIC `1730123456782` -> sees unauthorized PKR 95,000 bill | Citizen clicks **"No, Dispute / Fake Claim"**. Relayer submits on-chain response. Status transitions from `UNDER_REVIEW` to `5 ESCALATED`. |
| **5. Auditor Decision** | Human Auditor investigates escalated claim | `/auditor/claims/[id]` | Reviews AI forensic flags, patient dispute, notes | Auditor inputs reason ($\ge 20$ chars) and clicks **"Reject Claim (4)"**. Status transitions to `4 REJECTED`. AI is blocked from approving. |
| **6. Tamper Mismatch Demonstration** | Presenter alters database record in demo sandbox | `/demo-sandbox` | Changes PKR 48,000 to PKR 98,000 in SQLite | Presenter clicks "Audit On-Chain Authenticity". Computed hash mismatch immediately triggers bold red `TAMPER MISMATCH` badge. |
| **7. Executive Governance Dashboard** | Admin / Auditor General inspects macro health | `/admin` or `/` | System overview | Real-time aggregate KPI counters, total funds protected from fraudulent disbursement, active hospital counts, and Avalanche C-Chain transaction feeds. |
