# SehatChain AI — Smart Contract Security Analysis

## Overview
This security analysis assesses the trust boundaries, threat models, attack surfaces, and defensive patterns of the `SehatChainRegistry` smart contract.

---

## 1. Access Control Matrix

The contract enforces strict role segregation via OpenZeppelin's `AccessControl` implementation:

| Function Name | `DEFAULT_ADMIN_ROLE` | `HOSPITAL_ROLE` | `AGENT_ROLE` | `RELAYER_ROLE` | `AUDITOR_ROLE` | Unauthenticated / Public |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `registerHospital` | **ALLOW** | DENY | DENY | DENY | DENY | DENY |
| `setPackageRate` | **ALLOW** | DENY | DENY | DENY | DENY | DENY |
| `grantRole` / `revokeRole` | **ALLOW** | DENY | DENY | DENY | DENY | DENY |
| `registerClaim` | DENY | **ALLOW** | DENY | DENY | DENY | DENY |
| `recordAnalysis` | DENY | DENY | **ALLOW** | DENY | DENY | DENY |
| `recordPatientResponse` | DENY | DENY | DENY | **ALLOW** | DENY | DENY |
| `recordDecision` | DENY | DENY | DENY | DENY | **ALLOW** | DENY |
| `verifyClaim` (view) | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** |
| `getClaim` (view) | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** | **ALLOW** |

---

## 2. Input Validation & Zero-Value Defenses

1. **Duplicate Claim Registration Guard:**
   ```solidity
   if (_claims[claimId].status != STATUS_NONE) revert ClaimExists(claimId);
   ```
   Prevents hospital wallets or malicious actors from overwriting existing claim fingerprints, resetting claim status, or reusing IDs across different hospital facilities.
2. **Zero-Value Guards:**
   - `claimId == bytes32(0)`: Reverts `ZeroValue()`. Prevents null identifier queries and storage corruption.
   - `fingerprint == bytes32(0)`: Reverts `ZeroValue()`. Prevents empty hashes that would trivially match non-existent or zeroed records.
   - `amountPkr == 0`: Reverts `ZeroValue()`. Zero-rupee healthcare claims are structurally invalid.
   - `wallet == address(0)` in `registerHospital`: Reverts `ZeroValue()`. Prevents accidental burning of hospital authority.
3. **Ceiling Rate Guard:**
   - Package rates are checked prior to storage insertion:
     ```solidity
     uint256 maxRate = packageRate[packageCode];
     if (maxRate == 0) revert UnknownPackage(packageCode);
     if (amountPkr > maxRate) revert AmountAboveRate(amountPkr, maxRate);
     ```
   - Even if a compromised hospital wallet attempts to submit an inflated claim (upcoding or rate tampering), the EVM unconditionally reverts the transaction.

---

## 3. Reentrancy Analysis (N/A Justification)

- **Finding:** Reentrancy vulnerabilities (`SWC-107`) occur when a contract performs an external call (such as `.call{value: ...}("")` or interacting with an untrusted ERC20/ERC721 token contract) before completing internal state updates.
- **Contract Architecture:**
  - `SehatChainRegistry` contains **zero external calls**.
  - `SehatChainRegistry` accepts **zero native tokens (AVAX/ETH)** and contains no payable functions.
  - `SehatChainRegistry` holds **zero ERC-20 / ERC-721 balances**.
  - All state mutations are internal `SSTORE` operations on local mappings.
- **Conclusion:** Reentrancy is structurally impossible in this design. Integrating OpenZeppelin's `ReentrancyGuard` would add redundant gas overhead (~2,400 gas per write transaction) without providing any security benefit.

---

## 4. Front-Running & MEV Relevance

- **Transaction Ordering Manipulation (Front-Running):**
  - In DeFi protocols, front-running allows searchers to sandwich trades or extract liquidation arbitrage.
  - In `SehatChainRegistry`:
    - Only registered hospital wallets can submit claims.
    - Only the authorized agent wallet can score claims.
    - Only the authorized relayer wallet can submit patient responses.
    - Only authorized auditor wallets can approve/reject claims.
    - Claims carry immutable UUIDv4 hashes; an external observer copying transaction data cannot benefit because payouts are settled off-chain to verified healthcare bank accounts.
- **Avalanche C-Chain Considerations:**
  - Avalanche C-Chain operates with Snowman consensus and a high-throughput mempool. The absence of on-chain liquidity pools or financial arbitrage opportunities renders MEV exploitation non-viable against this contract.

---

## 5. Event Data Minimization & Privacy Preservation

- **GDPR / Health Data Compliance:**
  - Public blockchains are permanently immutable. Any sensitive personal data (names, CNIC identity numbers, clinical diagnoses, phone numbers) written to an event log or storage slot remains publicly queryable forever.
- **Design Safeguards:**
  - The contract strictly emits:
    - Opaque 32-byte hashes (`claimId`, `hospitalId`, `fingerprint`, `analysisHash`, `reasonHash`).
    - Standard numeric codes (`packageCode`, `status`, `riskScore`).
    - Numeric amounts in PKR (`amountPkr`, `ratePkr`).
    - Boolean confirmation flags (`confirmed`).
  - **Zero PII Leakage:** Even if an observer reconstructs the entire event log history, zero patient identities or medical narratives can be extracted without possession of the off-chain pre-image salt and database records.

---

## 6. Key Management & Custodial Architecture

### Demo Environment Threats
In the hackathon architecture, the backend server maintains an encrypted custodial keystore for demo entities:
- Hospital demo wallets (1 wallet per participating facility).
- AI agent worker wallet (`AGENT_ROLE`).
- Patient SMS relayer wallet (`RELAYER_ROLE`).
- Deployer / Admin wallet (`DEFAULT_ADMIN_ROLE`).

### Risks & Mitigations
| Threat Vector | Impact | Mitigation Strategy |
|---|---|---|
| Backend Host Compromise | Attacker obtains keystore private keys | Keystore files are encrypted at rest with AES-256-GCM. Decryption keys are injected exclusively via runtime environment variables (`HOSPITAL_PRIVATE_KEY`, `AGENT_PRIVATE_KEY`). |
| Role Separation | Single key breach should not compromise entire system | Admin, Hospital, Agent, Relayer, and Auditor roles use distinct keypairs. Compromise of an agent key does not grant admin or hospital authority. |
| Production Roadmap | Custodial key compromise in production | In a live provincial deployment, hospitals manage self-custodial hardware wallets (Ledger/Trezor) or MPC wallets (Fireblocks/Turnkey). Auditors sign decisions using institutional Web3 auth (PKI-backed smart cards). |

---

## 7. AGENT_ROLE Compromise Boundary Analysis

A critical architectural requirement is evaluating the maximum blast radius if the backend AI service (`AGENT_ROLE`) is fully compromised:

- **What an Attacker CAN Do with `AGENT_ROLE`:**
  - Call `recordAnalysis` on claims currently in `SUBMITTED (1)` status.
  - Set `riskScore` to an arbitrary value (0–100).
  - Force claims to transition to `UNDER_REVIEW (2)` (by sending `riskScore < 80`).
  - Force claims to transition to `ESCALATED (5)` (by sending `riskScore >= 80`).
- **What an Attacker CANNOT Do with `AGENT_ROLE`:**
  - **CANNOT APPROVE CLAIMS:** The contract enforces that only `AUDITOR_ROLE` can invoke `recordDecision(..., 3, ...)`. The agent function has no code path to set `status = 3 (APPROVED)`.
  - **CANNOT REJECT CLAIMS:** The agent function has no code path to set `status = 4 (REJECTED)`.
  - **CANNOT SIPHON FUNDS:** The contract holds no funds and controls no treasury payouts.
  - **CANNOT MODIFY AMOUNTS OR FINGERPRINTS:** The agent cannot alter `amountPkr`, `packageCode`, or `fingerprint`.
- **Conclusion:** The AI agent operates strictly as a triaging tool. Even in the worst-case compromise scenario, every claim must still pass through a certified human auditor (`AUDITOR_ROLE`) before any provincial disbursement can occur.

---

## 8. Testnet-Only Disclaimer

> **IMPORTANT DISCLAIMER FOR AUDITORS & JUDGES:**
> This smart contract suite is designed and deployed as a proof-of-concept for the **Team1 Avalanche Basecamp Hackathon (GIKI, Nov 27–28, 2026)** on the Avalanche Fuji C-Chain testnet. It has undergone internal unit testing and static analysis, but has **not** received a formal third-party smart contract security audit (e.g. from OpenZeppelin, Trail of Bits, or CertiK). It is not intended for mainnet deployment or live financial disbursements without formal mathematical verification and comprehensive external security audits.
