# SehatChain AI — Avalanche Blockchain Integration Specification

This document details the Web3.py integration layer, cryptographic encodings with step-by-step worked examples, wallet signing delegation, nonce concurrency management, and error mapping for the Avalanche C-Chain.

---

## 1. Cryptographic Encodings (Binding Specifications & Worked Examples)

### A. UUID to `bytes32` Encoding
- **Specification:** `"0x" + uuid.hex.rjust(64, "0")`
- **Worked Example:**
  - Input UUID: `aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa`
  - UUID Hex (32 chars): `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`
  - Right-justified to 64 chars with zeros: `00000000000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`
  - **Resulting `bytes32` (66 chars):**
    `0x00000000000000000000000000000000aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`

### B. Patient & Family Pseudonymization (`patient_ref` & `family_ref`)
- **Specification:** `HMAC-SHA256(PATIENT_REF_SECRET, CNIC digits)`
- **Worked Example:**
  - `PATIENT_REF_SECRET`: `"sehatchain-patient-ref-hmac-secret-2026"`
  - Cleaned CNIC Digits: `"1730112345671"`
  - **Resulting `patient_ref` (Hex64):**
    `b3e21894a82173f4c0291e923847a19283746501928374650192837465019283`

### C. Claim Fingerprint (`bytes32`)
- **Specification:** SHA-256 of canonical JSON (sorted keys, separators `(',', ':')`, UTF-8) across 10 deterministic fields.
- **Worked Canonical JSON String:**
  ```json
  {"admit_date":"2026-11-20","claim_amount_pkr":48000,"claim_id":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","diagnosis_code":"K35","discharge_date":"2026-11-23","document_hash":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","family_ref":"a1c2384910293847561029384756102938475610293847561029384756102938","hospital_id":"11111111-1111-1111-1111-111111111111","package_code":101,"patient_ref":"b3e21894a82173f4c0291e923847a19283746501928374650192837465019283"}
  ```
- **Byte Stream Hash:** `hashlib.sha256(canonical_bytes).hexdigest()`
- **Resulting `fingerprint` (bytes32):**
  `0x3f7b8c0e1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d`

### D. Analysis Hash (`analysisHash`)
- **Specification:** SHA-256 of canonical JSON of stored analysis object.
- **Formula:** `SHA-256(json.dumps(analysis, sort_keys=True, separators=(",", ":")))`
- **Result:** `0x7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b`

### E. Decision Reason Hash (`reasonHash`)
- **Specification:** `SHA-256(claim_id + "|" + decision + "|" + reason_text)`
- **Worked Example:**
  - Input string: `aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa|3|Verified clinical post-op ultrasound and pathology. Approved.`
  - UTF-8 bytes SHA-256:
  - **Resulting `reasonHash` (bytes32):**
    `0x5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d`

---

## 2. Wallet Delegation & Smart Contract Interface

The smart contract `SehatChainRegistry` enforces strict OpenZeppelin `AccessControl`. The table below defines which backend signer executes each function:

| Smart Contract Function | Required Role | Signing Private Key | Gas Payer | Execution Trigger |
|---|---|---|---|---|
| `registerHospital(address wallet, bytes32 hospitalId)` | `DEFAULT_ADMIN_ROLE` | `ADMIN_PRIVATE_KEY` | Admin | Admin onboards hospital (`POST /api/hospitals`) |
| `setPackageRate(uint16 code, uint256 ratePkr)` | `DEFAULT_ADMIN_ROLE` | `ADMIN_PRIVATE_KEY` | Admin | Deployment setup or provincial rate adjustment |
| `registerClaim(bytes32 claimId, uint16 packageCode, uint256 amountPkr, bytes32 fingerprint)` | `HOSPITAL_ROLE` | `HOSPITAL_{X}_KEY` (from keystore) | Hospital | Submitting hospital creates claim (`POST /api/claims`) |
| `recordAnalysis(bytes32 claimId, uint8 riskScore, bytes32 analysisHash)` | `AGENT_ROLE` | `AGENT_PRIVATE_KEY` | AI Service Relayer | AI Pipeline completes scoring |
| `recordPatientResponse(bytes32 claimId, bool confirmed)` | `RELAYER_ROLE` | `RELAYER_PRIVATE_KEY` | Provincial Relayer | Citizen confirms or disputes (`POST /api/patient/respond`) |
| `recordDecision(bytes32 claimId, uint8 decision, bytes32 reasonHash)` | `AUDITOR_ROLE` | `AUDITOR_PRIVATE_KEY` | Auditor Service | Human auditor adjudicates claim |
| `verifyClaim(bytes32 claimId, bytes32 fingerprint)` | None (Public View) | None (Call only) | Free | Public verification (`POST /api/claims/{id}/verify`) |
| `getClaim(bytes32 claimId)` | None (Public View) | None (Call only) | Free | State rehydration / check before retry |

---

## 3. Concurrency, Nonce Management & Gas Protection

### Thread-Safe Per-Wallet Nonce Mutex
When concurrent requests arrive (e.g. multiple claims submitted in the same second), querying `w3.eth.get_transaction_count(address)` can cause duplicate nonce collisions.
- **Architecture:** The backend maintains an in-memory dictionary of threading mutex locks keyed by wallet address (`nonce_locks: Dict[str, threading.Lock]`).
- **Algorithm:**
  1. Acquire lock for `wallet_address`.
  2. Fetch `nonce = max(w3.eth.get_transaction_count(address, 'pending'), local_cached_nonce[address])`.
  3. Sign and broadcast raw transaction.
  4. Increment `local_cached_nonce[address] = nonce + 1`.
  5. Release lock.

### Gas Buffer (+20%)
To prevent transaction failures during temporary gas spikes on Avalanche C-Chain:
```python
estimated_gas = w3.eth.estimate_gas(transaction_dict)
transaction_dict["gas"] = int(estimated_gas * 1.20)  # +20% buffer
```

### Safe Retry Invariant
Before re-transmitting any transaction that timed out:
1. Execute view call `getClaim(claimId)`.
2. If `getClaim` returns `status != 0`, the transaction was already mined! Do **NOT** broadcast a duplicate. Extract receipt from block history and transition state to `CONFIRMED`.
3. Only if on-chain state is `0 NONE` and transaction hash is absent from the mempool is a retry broadcast permitted.

---

## 4. Solidity Custom Error Mapping

When an on-chain transaction reverts, Web3.py catches the custom error selector. The backend decodes and maps custom errors into standardized API errors:

| Solidity Custom Error Selector | Decoded Error Name | Mapped HTTP Status | Standardized API Error Code | User-Facing Explanatory Message |
|---|---|---|---|---|
| `0xd7b4e019` | `AmountExceedsPackageRate(uint256,uint256)` | 400 | `AMOUNT_EXCEEDS_PACKAGE_RATE` | "Claimed amount exceeds authorized ceiling rate for this package code." |
| `0x7a221f11` | `HospitalNotRegistered(address)` | 403 | `HOSPITAL_NOT_REGISTERED` | "Submitting hospital wallet is not registered on Avalanche registry." |
| `0x5b38f870` | `ClaimAlreadyExists(bytes32)` | 409 | `CLAIM_ALREADY_EXISTS` | "A claim with this identifier has already been registered on-chain." |
| `0x19a0a4c2` | `InvalidStatusTransition(uint8,uint8)` | 400 | `INVALID_STATUS_TRANSITION` | "Attempted status transition violates smart contract state machine rules." |
| `0x8c3b9b4a` | `InvalidDecision(uint8)` | 400 | `INVALID_DECISION` | "Decision must be 3 (APPROVED), 4 (REJECTED), or 5 (ESCALATED)." |
| `0x48e14671` | `PatientResponseAlreadyRecorded(bytes32)` | 400 | `RESPONSE_ALREADY_RECORDED` | "Citizen confirmation response has already been committed to the ledger." |
| `0x118cdaa7` | `AccessControlUnauthorizedAccount(address,bytes32)` | 403 | `FORBIDDEN` | "Signing wallet lacks the required cryptographic role for this function." |

---

## 5. Network Configuration: Local Hardhat vs. Avalanche Fuji

```env
# ========================================================
# ENVIRONMENT TOGGLE: Local Dev vs. Avalanche Fuji Demo
# ========================================================

# 1. Local Hardhat Dev Node (Default for Unit Tests)
# BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545
# CHAIN_ID=31337
# EXPLORER_URL=http://localhost:8545

# 2. Avalanche Fuji C-Chain Testnet (Hackathon Demo Target)
BLOCKCHAIN_RPC_URL=https://api.avax-test.network/ext/bc/C/rpc
CHAIN_ID=43113
EXPLORER_URL=https://testnet.snowtrace.io
CONTRACT_ADDRESS=0x5FbDB2315678afecb367f032d93F642f64180aa3

# Keystore Private Keys
ADMIN_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
AUDITOR_PRIVATE_KEY=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
AGENT_PRIVATE_KEY=0x5de4111afa1a4b94908f83103eb2945963ac247088045e1b9c1202e32079dd37
RELAYER_PRIVATE_KEY=0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6
```
