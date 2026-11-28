# SehatChain AI — Blockchain Requirements & Trust Model

## Step 0 — Trust Model Restatement & Open Questions

### 10-Line Trust Model Restatement
1. **Untrusted Actors:** Hospitals are financially incentivized to inflate claim amounts, report phantom procedures, or retroactively alter billing records; patients may dispute legitimate procedures or collude; off-chain AI pipelines may produce biased or manipulated risk scores; backend database servers are vulnerable to administrative tampering or unauthorized updates.
2. **On-Chain Guarantees:** The Avalanche blockchain provides an immutable, append-only, tamper-evident registry where registered claim fingerprints cannot be altered, forged, or deleted once published.
3. **Role-Enforced State Machine:** Transition logic is cryptographically constrained on-chain: hospitals can only submit within authorized ceiling rates; AI agents can only score and escalate claims; only certified human auditors can approve or reject claims.
4. **Rate Enforcement:** Package reimbursement caps are rigidly enforced at claim submission, preventing over-ceiling billing at the smart contract boundary.
5. **Deterministic Integrity:** Any off-chain record discrepancy or retroactive database mutation is immediately detected by comparing the canonical SHA-256 fingerprint against the immutable on-chain hash.
6. **Zero PII Exposure:** Patient identity, medical history, clinical diagnoses, and confidential documents are strictly preserved off-chain; zero personal identifiable data touches the ledger.
7. **What the Chain Does NOT Guarantee:** The blockchain *cannot* verify the underlying medical veracity of a procedure, physical patient presence at the hospital without biometric proof, or whether clinical care complied with health standards.
8. **Oracle Limitation:** The smart contract relies on authorized wallets (roles) for off-chain facts (AI scores, patient dispute responses, auditor decisions); it guarantees that only authorized identities executed those transitions, not the real-world truth of their claims.
9. **Final Settlement Boundary:** The smart contract acts as an audit and authorization oracle; actual fiat PKR disbursements are handled off-chain via provincial treasury systems based on contract states.
10. **Immutable History via Events:** Complete chronological claim progression is permanently logged in EVM event logs, providing an irrefutable audit trail for provincial regulators and external oversight bodies.

---

### Open Questions (Dev 2 / Backend Alignment)
1. **UUID to Bytes32 Left-Padding Convention:** The shared specification states `claimId bytes32 = "0x" + uuid.hex.rjust(64, "0")`. This results in 16 leading zero bytes followed by 16 bytes of UUID data (big-endian left padding). Dev 2 must ensure the backend Web3.py layer formats UUIDs identically across all RPC calls, rather than right-padding with trailing zeros.
2. **Package Rate Currency Representation:** Rates are documented as `int (whole rupees)`. The smart contract stores `uint256 amountPkr` and `packageRate[code]`. Confirming that no fractional paisas (sub-units) are required, and 1 PKR = 1 unit on-chain.
3. **Patient Dispute Timing Window:** If a patient submits a dispute via SMS/relayer *after* an auditor has already executed `recordDecision(APPROVED)`, the contract must reject the transition because `APPROVED` is a terminal state. Dev 2 should clarify if patient verification has an enforced deadline prior to auditor review.
4. **AI Re-Analysis Policy:** If the AI agent re-analyzes a claim (e.g. secondary ensemble run), does the contract allow multiple `recordAnalysis` calls while still in `SUBMITTED` status, or is it strictly one-shot? (Contract design treats it as a one-way transition out of `SUBMITTED`).
5. **Relayer Nonce & Gas Sponsorship:** When the backend relayer submits `recordPatientResponse`, who sponsors gas on Avalanche Fuji? Confirm backend uses a dedicated relayer wallet funded by testnet AVAX faucet.

---

## Step 1 — Functional & Non-Functional Requirements

### 1. Data Classification

#### On-Chain Data (Permitted)
The smart contract stores only the absolute minimum state required for tamper-evidence, state machine gating, and rate enforcement:
- `claimId` (`bytes32`): 128-bit UUIDv4, left-padded to 32 bytes (`0x00...<uuid_hex>`).
- `hospital` (`address`): Authorized Ethereum/Avalanche wallet address of the submitting healthcare facility.
- `hospitalId` (`bytes32`): 128-bit UUIDv4 of the hospital entity, left-padded to 32 bytes.
- `packageCode` (`uint16`): Sehat Card package identifier (101–115).
- `amountPkr` (`uint256`): Billed claim reimbursement in whole Pakistani Rupees (PKR).
- `fingerprint` (`bytes32`): SHA-256 digest of canonical sorted JSON containing claim metadata.
- `status` (`uint8`): State enumeration (0 = NONE, 1 = SUBMITTED, 2 = UNDER_REVIEW, 3 = APPROVED, 4 = REJECTED, 5 = ESCALATED).
- `riskScore` (`uint8`): AI fraud risk assessment score (integer 0–100).
- `analysisHash` (`bytes32`): SHA-256 digest of full off-chain AI analysis output.
- `patientConfirmed` (`int8`): Patient verification flag (-1 = NONE/PENDING, 0 = DISPUTED/NO, 1 = CONFIRMED/YES).
- `registeredAt` (`uint64`): Unix epoch timestamp of claim submission.
- `updatedAt` (`uint64`): Unix epoch timestamp of latest state transition.
- `reasonHash` (`bytes32`): SHA-256 digest of auditor rationale (`claim_id|decision|reason_text`), logged via event.
- `packageRate` (`uint256`): Ceiling reimbursement rate in PKR per package code.

#### Explicit NEVER-On-Chain Data (Strictly Prohibited)
The following fields MUST NEVER be stored in contract storage, passed as public function parameters, or emitted in event logs:
- **Personally Identifiable Information (PII):**
  - Patient legal full name, father's/spouse's name.
  - National Identity Card numbers (CNIC / B-form numbers).
  - Phone numbers, physical postal addresses, email addresses.
  - Family head identities or relations.
- **Medical & Clinical Data:**
  - Free-text medical diagnoses, physician clinical notes, surgical details.
  - Lab test results, radiology reports, operative summaries.
  - Detailed drug prescriptions or treatment logs.
- **Unstructured Files & Documents:**
  - Raw discharge summaries, bills, invoices, ID card scans, or imaging files.
  - Off-chain storage URLs (e.g. S3 buckets, IPFS gateway links) that could leak identifiers or host confidential documents.
- **Cryptographic Secrets:**
  - `PATIENT_REF_SECRET` (used for off-chain HMAC-SHA256 generation).
  - JWT signing secrets, database credentials, or private keys.

---

### 2. Functional Requirements by Role

| ID | Role | Functional Requirement |
|---|---|---|
| **FR-1** | `DEFAULT_ADMIN_ROLE` | Admin can register a hospital by mapping its signing wallet address to its `hospitalId` (`bytes32`) and granting `HOSPITAL_ROLE`. Reverts if wallet is zero address or already registered. |
| **FR-2** | `DEFAULT_ADMIN_ROLE` | Admin can configure or update ceiling reimbursement rates (`ratePkr`) for valid package codes (101–115). |
| **FR-3** | `DEFAULT_ADMIN_ROLE` | Admin can manage role assignments (`grantRole`, `revokeRole`) following OpenZeppelin `AccessControl` standards. |
| **FR-4** | `HOSPITAL_ROLE` | Authorized hospital wallet can register a new claim via `registerClaim(claimId, packageCode, amountPkr, fingerprint)`. |
| **FR-5** | `HOSPITAL_ROLE` | Registration enforces that `packageCode` exists, `amountPkr <= packageRate[packageCode]`, `amountPkr > 0`, `claimId != 0`, `fingerprint != 0`, and the claim does not already exist. |
| **FR-6** | `HOSPITAL_ROLE` | Claim registration sets initial status to `SUBMITTED (1)`, sets `registeredAt` and `updatedAt` to `block.timestamp`, and sets `patientConfirmed` to `-1` (unanswered). |
| **FR-7** | `AGENT_ROLE` | AI agent service can execute `recordAnalysis(claimId, riskScore, analysisHash)`. Claim must be in `SUBMITTED` status. |
| **FR-8** | `AGENT_ROLE` | If `riskScore >= 80`, claim transitions to `ESCALATED (5)`. If `riskScore < 80`, claim transitions to `UNDER_REVIEW (2)`. Agent is **strictly prohibited** from setting status to `APPROVED` or `REJECTED`. |
| **FR-9** | `RELAYER_ROLE` | Backend relayer can submit patient SMS/portal responses via `recordPatientResponse(claimId, confirmed)`. |
| **FR-10** | `RELAYER_ROLE` | If `confirmed == false` (patient disputes admission/treatment), claim transitions to `ESCALATED (5)` if currently in `SUBMITTED` or `UNDER_REVIEW`. If `confirmed == true`, `patientConfirmed` is recorded as `1` without demoting status. |
| **FR-11** | `AUDITOR_ROLE` | Certified human auditor can execute `recordDecision(claimId, decision, reasonHash)` where `decision` is `APPROVED (3)`, `REJECTED (4)`, or `ESCALATED (5)`. |
| **FR-12** | `AUDITOR_ROLE` | Auditor can only approve or reject claims currently in `UNDER_REVIEW (2)` or `ESCALATED (5)`. Cannot approve directly from `SUBMITTED (1)`. |
| **FR-13** | `AUDITOR_ROLE` | Auditor transitions to `APPROVED` or `REJECTED` are final (terminal states). Once decided, no further transitions are allowed. |
| **FR-14** | Public / Verifier | Anyone can query `verifyClaim(claimId, fingerprint)` which returns `true` if and only if the claim exists and the provided SHA-256 fingerprint exactly matches on-chain state. |
| **FR-15** | Public / Verifier | Anyone can inspect public claim state via `getClaim(claimId)`, returning non-confidential on-chain fields. |

---

### 3. Non-Functional Requirements

- **NFR-1: Gas-Conscious Storage Layout:**
  Contract storage must pack variables tightly into 32-byte slots. The core `Claim` struct must occupy at most 5 storage slots (160 bytes total), minimizing cold `SSTORE` (20,000 gas) and warm `SSTORE` (2,900 / 5,000 gas) operations.
- **NFR-2: Zero Storage Arrays:**
  Storage arrays (`Claim[]` or `bytes32[]`) are strictly prohibited in contract state to prevent unbounded storage growth and denial-of-service (DoS) via gas limit exhaustion during iterations. All historical claim indexing and list queries are handled via indexed EVM event logs and off-chain indexers.
- **NFR-3: Complete Event Auditability:**
  Every state change, rate modification, and registration must emit an indexed event containing relevant identifiers (`claimId`, `hospitalId`, `status`, `actor`). The complete chronological lifecycle of a claim can be deterministically reconstructed from event logs.
- **NFR-4: Custom Errors over Require Strings:**
  All validation failures must revert using Solidity 0.8.24 custom errors (e.g., `error AmountAboveRate(uint256 amount, uint256 maxRate);`) rather than revert strings, saving contract deployment bytecode and execution gas.
- **NFR-5: Comprehensive NatSpec Documentation:**
  All interfaces, structs, events, custom errors, and public/external functions must adhere to the Ethereum Natural Specification format (`@title`, `@notice`, `@dev`, `@param`, `@return`).
- **NFR-6: Zero Native Balance (No Fund Holding):**
  The contract serves solely as an immutable data and state registry. It must contain no `receive()` or `fallback()` functions, accepts zero AVAX/ETH, and holds zero token balances, eliminating all fund-draining exploit vectors.
- **NFR-7: Immutability & Redeployment Policy:**
  No proxy-based upgradeability (such as ERC-1967 or UUPS) is implemented. In the event of a critical logic upgrade, a new contract instance will be deployed, package rates initialized, and backend pointers updated. This guarantees zero proxy storage collision risks and complete audit trail immutability for hackathon evaluation.
- **NFR-8: Deterministic Compiler Target:**
  Solidity compiler fixed at `0.8.24` with optimizer enabled (`runs: 200`), targeting the EVM configuration compatible with Avalanche C-Chain (Paris/Shanghai/Cancun EVM features).
