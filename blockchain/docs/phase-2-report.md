# SehatChain AI — Blockchain Phase 2 Report

**Role:** Principal Smart Contract Engineer  
**Scope:** `blockchain/` only  
**Audit Disclaimer:** `SehatChainRegistry` has **not** been audited by a third party.

---

## 1. Completed Phase 2 Deliverables

- **Fuji Explorer & Network Config**:
  - Updated `hardhat.config.ts` with `avalancheFujiTestnet` (`chainId: 43113`), Routescan/Snowtrace verification URL (`https://api.routescan.io/v2/network/testnet/evm/43113/etherscan`), and `sourcify` enabled.
  - Updated `package.json` with `check:local`, `check:fuji`, `demo:local`, `demo:fuji`, `deploy:fuji`.
- **Gas Budget & Resilience Runbook (`docs/fuji-runbook.md`)**:
  - Computed AVAX budget for 8 distinct wallets (~150 txs/wallet with 3x buffer at 25 gwei): `0.25 AVAX` (Admin), `1.45 AVAX` (each Hospital), `0.65 AVAX` (Agent), `0.40 AVAX` (Relayer), `0.40 AVAX` (Auditor).
  - Documented `< 2 min` one-command local fallback, 3 alternate Fuji RPC endpoints, and leaked-key rotation steps.
- **Post-Deploy Verification (`scripts/check.ts`)**:
  - Verifies contract bytecode, all 4 governance/service roles (`DEFAULT_ADMIN_ROLE`, `AGENT_ROLE`, `RELAYER_ROLE`, `AUDITOR_ROLE`), all 15 `packageRate` values (`101–115`), and all 4 `hospitalIdOf` + `HOSPITAL_ROLE` mappings.
- **5-Scenario Stage Demo (`scripts/demo.ts`)**:
  - Tested end-to-end on `localhost` (`0x5FbDB2315678afecb367f032d93F642f64180aa3`):
    1. `registerClaim` confirmed (`0x214559d11cb287b82a6908eea053b0573d5dd93482156e9d24b03852ac132348`)
    2. `verifyClaim(cleanFp)` → `true`
    3. `verifyClaim(alteredFp)` → `false`
    4. `recordAnalysis(86)` → `ESCALATED` (`0x0a395cd736a6e888b1eed2e2a7eff29424a3e4289039661730c557e6ff4d24e8`); `recordDecision(4 REJECTED)` (`0xb3afaaa5caf93417cc4e961badf850e5a8fd97c0edeb99c4868849716e34de3a`); full `StatusChanged` history printed (`0 -> 1 -> 5 -> 4`)
    5. `registerClaim` above rate decoded `AmountAboveRate(amountPkr=75000, maxRatePkr=60000)`
- **Dev 2 Integration Check**:
  - Executed Dev 2's `pytest -m integration` (`backend/tests/test_chain_integration.py`) against the live local Hardhat node: **1 passed in 2.75s**.
- **Final Report**: `blockchain/docs/final-report.md`.

---

## 2. Live Fuji Deployment Gap (Action Required)

- Live Avalanche Fuji deployment (`npm run deploy:fuji`), Snowtrace source verification (`npx hardhat verify --network fuji`), and `demo:fuji` could **not** be executed because `blockchain/.env` does not yet contain funded Fuji wallet private keys or a `SNOWTRACE_API_KEY`.
- Once you fund the 8 Fuji wallets from the faucet and populate `blockchain/.env`, run:
  ```bash
  cd blockchain
  npm run deploy:fuji
  npx hardhat verify --network fuji <CONTRACT_ADDRESS> <ADMIN_ADDRESS>
  npm run check:fuji
  npm run demo:fuji
  ```
