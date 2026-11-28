# SehatChain AI — Blockchain Phase 1 Report

**Role:** Principal Smart Contract Engineer (Security-First)  
**Scope:** `blockchain/` only (zero edits to `frontend/` or `backend/`)  
**Audit Disclaimer:** This contract has **NOT** undergone an independent third-party security audit. Do not deploy to mainnet without a formal audit.

---

## 1. Deliverables Implemented

- **Contract (`contracts/SehatChainRegistry.sol`)**:
  - Implements `ISehatChainRegistry` (`Solidity 0.8.24`, OpenZeppelin `AccessControl`).
  - Packed `Claim` struct (5 storage slots), `packageRate` mapping, `hospitalIdOf` mapping; zero storage arrays, zero payable functions, zero external calls.
  - Full NatSpec on all functions, events, and custom errors.
- **Exhaustive Tests & Shared Vectors**:
  - `test/SehatChainRegistry.test.ts` (27 new `SehatChainRegistry` tests + 3 Phase 0 tests = **30 passing tests** using `loadFixture`).
  - `test/vectors.json`: 3 UUID → `bytes32` vectors and 3 canonical JSON → SHA-256 fingerprint vectors shared with Dev 2.
- **Configuration, Deployment & Smoke Testing**:
  - `config/hospitals.json` (4 demo KP hospitals) & `config/packages.json` (packages `101–115`).
  - `scripts/deploy.ts`: deploys `SehatChainRegistry`, grants `AGENT_ROLE`/`RELAYER_ROLE`/`AUDITOR_ROLE`, registers 4 hospitals, configures rates `101–115`, writes `deployments/localhost.json`, and exports `abi/SehatChainRegistry.json`.
  - `scripts/smoke.ts`: end-to-end claim lifecycle (`registerClaim` → `recordAnalysis` → `recordDecision` → `verifyClaim` returning `true`, status `3`).
  - `README.md` & updated `docs/backend-integration.md`.

---

## 2. Test & Coverage Summary

- **Hardhat Tests (`REPORT_GAS=true npx hardhat test`)**: **30 passing (0 failing)**
- **Solidity Coverage (`npx hardhat coverage`)**:
  - `contracts/SehatChainRegistry.sol`: **100% Statements | 100% Branches | 100% Functions | 100% Lines** (0 uncovered lines)
  - `contracts/ISehatChainRegistry.sol`: **100%** across all metrics
  - Overall workspace (`contracts/`): 81.71% Stmts, 79.65% Lines (due to legacy `SampleRegistry.sol` from Phase 0)

---

## 3. Gas Report (`SehatChainRegistry`, Solc 0.8.24, Optimizer 200 runs)

| Method | Min Gas | Max Gas | Avg Gas | Calls |
|---|---:|---:|---:|---:|
| `registerClaim` | — | — | **126,760** | 19 |
| `registerHospital` | 72,963 | 72,975 | **72,967** | 3 |
| `recordAnalysis` | 55,784 | 55,794 | **55,790** | 15 |
| `grantRole` | 51,524 | 51,536 | **51,531** | 5 |
| `setPackageRate` | 47,811 | 47,823 | **47,817** | 4 |
| `recordDecision` | 33,672 | 33,739 | **33,702** | 12 |
| `recordPatientResponse` | 31,371 | 33,389 | **32,250** | 7 |
| `revokeRole` | — | — | **29,572** | 1 |
| **Deployment** | — | — | **1,192,990** | 2% block limit |

---

## 4. Slither & Security Notes

- **Slither Availability:** `slither` CLI is not installed in the local environment (`Get-Command slither` returned null), so automated Slither static analysis could not be executed.
- **Manual Security Review Findings:**
  - **No Reentrancy Surface:** Zero ETH/AVAX transfers, zero `payable` functions, zero external contract calls.
  - **Strict Access Control:** All state mutations gated by OpenZeppelin `AccessControl` roles (`DEFAULT_ADMIN_ROLE`, `HOSPITAL_ROLE`, `AGENT_ROLE`, `RELAYER_ROLE`, `AUDITOR_ROLE`).
  - **Terminal State Immutability:** `STATUS_APPROVED (3)` and `STATUS_REJECTED (4)` cannot be exited by any role.
  - **Known Limitations:**
    1. `SehatChainRegistry` is non-upgradeable (redeploy policy per Phase 0 requirements).
    2. In local dev (`deploy.ts`), `AUDITOR_ADDRESS` and Hospital 1 (KTH) default to Hardhat signer #1 if separate env addresses are not provided; production/Fuji deployments must supply distinct addresses per role.
    3. `registerHospital` does not support hospital revocation/suspension on-chain in Phase 1 (off-chain DB tracks `SUSPENDED` status, and admin can `revokeRole(HOSPITAL_ROLE, wallet)`).

---

## 5. Exact Files Dev 2 Needs

- **Contract ABI:** `blockchain/abi/SehatChainRegistry.json`
- **Local Deployment Manifest:** `blockchain/deployments/localhost.json` (`address`: `0x5FbDB2315678afecb367f032d93F642f64180aa3`, `chainId`: `31337`)
- **Shared Encoding Vectors:** `blockchain/test/vectors.json`
- **Integration Reference:** `blockchain/docs/backend-integration.md`
