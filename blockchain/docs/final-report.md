# SehatChain AI — Blockchain Final Report

**Audit Disclaimer:** `SehatChainRegistry` has **NOT** undergone an independent third-party security audit. It is built for the Team1 Avalanche Basecamp Hackathon (GIKI, 27–28 Nov 2026) and is intended for testnet/local demonstration only.

---

## 1. Contract & Explorer Links

- **Local Hardhat Deployment (`deployments/localhost.json`, `chainId: 31337`):**
  - Contract Address: `0x5FbDB2315678afecb367f032d93F642f64180aa3` (Block `1`)
- **Avalanche Fuji C-Chain (`chainId: 43113`):**
  - *Pending funded Fuji wallets:* `blockchain/.env` does not yet contain funded Fuji private keys (`DEPLOYER_PRIVATE_KEY`, `SNOWTRACE_API_KEY`). Once funded per `docs/fuji-runbook.md`, run `npm run deploy:fuji`, `npx hardhat verify --network fuji <ADDRESS> <ADMIN>`, `npm run check:fuji`, and `npm run demo:fuji` to populate `deployments/fuji.json` and Snowtrace explorer links (`https://testnet.snowtrace.io/address/<ADDRESS>#code`).

---

## 2. Role Table

| Role | Purpose | Localhost Address |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | Deploy, grant/revoke roles, `registerHospital`, `setPackageRate` | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| `AUDITOR_ROLE` | `recordDecision` (3 APPROVED, 4 REJECTED, 5 ESCALATED) | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| `AGENT_ROLE` | `recordAnalysis` (scores 0–100; >=80 auto-escalates) | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
| `RELAYER_ROLE` | `recordPatientResponse` (dispute auto-escalates) | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |
| `HOSPITAL_ROLE` (4 Demo Hospitals) | `registerClaim` (must also have `hospitalIdOf[msg.sender] != 0`) | KTH, LRH, HMC, PIC in `deployments/localhost.json` |

---

## 3. Gas Report, Test & Coverage Summary

- **Tests (`npx hardhat test`)**: **30 passing (0 failing)**
- **Coverage (`npx hardhat coverage`)**: **`SehatChainRegistry.sol`: 100% Statements, 100% Branches, 100% Functions, 100% Lines**
- **Gas per Function (`Solc 0.8.24`, optimizer `200` runs):**
  - `registerClaim`: `126,760` avg
  - `registerHospital`: `72,967` avg
  - `recordAnalysis`: `55,790` avg
  - `setPackageRate`: `47,817` avg
  - `recordDecision`: `33,702` avg
  - `recordPatientResponse`: `32,250` avg
  - Deployment: `1,192,990` (`2%` block limit)
- **Slither Notes:** `slither` CLI was not installed in the local environment. Manual review confirmed zero `payable` functions, zero external calls, no storage arrays, and strict OpenZeppelin `AccessControl` + terminal state guards.

---

## 4. Known Limitations

1. **Testnet / Local Only:** Not third-party audited; never use for real patient funds or production data.
2. **Custodial Demo Hospital Keys:** Backend holds demo hospital signing keys in `hospital_keys.json` for hackathon UX; production would require hospital-held HSM/hardware signers.
3. **No Upgradeability:** Contract is immutable (redeploy policy).
4. **Integrity $\ne$ Medical Truthfulness:** Blockchain proves *when* a claim hash was committed, *who* signed it, and *that* off-chain records have not been silently altered — it cannot prove a medical procedure actually occurred without patient verification and clinical audit.

---

## 5. 60-Second "Why Blockchain" Pitch for Judges

> "In KP's Sehat Card program, the same hospital that submits a Rs 250,000 claim also controls the database record — meaning records can be quietly edited years before an audit. SehatChain AI doesn't put sensitive patient names or diagnoses on-chain; it puts a cryptographic SHA-256 fingerprint of each claim on Avalanche, along with strict smart-contract rules. Our AI can score and escalate suspicious claims, but the contract itself mathematically blocks AI from approving payouts — only a human auditor's wallet can approve or reject. If anyone alters a single rupee in the hospital database later, `verifyClaim` immediately flags a tamper `MISMATCH`."
