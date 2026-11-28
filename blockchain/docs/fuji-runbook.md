# SehatChain AI — Avalanche Fuji Runbook & Resilience Guide

## 1. Fuji Wallet Topology (8 Distinct Wallets)

Keep private keys **strictly** in `blockchain/.env` (gitignored) and `backend/hospital_keys.json` (or `.env`). Never commit keys to git, docs, or logs.

| Wallet | On-Chain Role | Purpose | Target Balance (3x Buffer) |
|---|---|---|---:|
| `DEPLOYER / ADMIN` | `DEFAULT_ADMIN_ROLE` | Deploy contract, grant roles, register 4 hospitals, set 15 rates | **0.25 AVAX** |
| `AGENT` | `AGENT_ROLE` | `recordAnalysis` (~55,790 gas × 150 txs) | **0.65 AVAX** |
| `RELAYER` | `RELAYER_ROLE` | `recordPatientResponse` (~32,250 gas × 150 txs) | **0.40 AVAX** |
| `AUDITOR` | `AUDITOR_ROLE` | `recordDecision` (~33,702 gas × 150 txs) | **0.40 AVAX** |
| `HOSPITAL_1 (KTH)` | `HOSPITAL_ROLE` | `registerClaim` (~126,760 gas × 150 txs) | **1.45 AVAX** |
| `HOSPITAL_2 (LRH)` | `HOSPITAL_ROLE` | `registerClaim` (~126,760 gas × 150 txs) | **1.45 AVAX** |
| `HOSPITAL_3 (HMC)` | `HOSPITAL_ROLE` | `registerClaim` (~126,760 gas × 150 txs) | **1.45 AVAX** |
| `HOSPITAL_4 (PIC)` | `HOSPITAL_ROLE` | `registerClaim` (~126,760 gas × 150 txs) | **1.45 AVAX** |

### Gas Math (Fuji @ 25 nAVAX / gwei, 150 txs/wallet, 3x Safety Buffer)
$$\text{AVAX} = \text{AvgGas} \times 150 \times 25 \times 10^{-9} \times 3$$
- Deployment (`1,192,990` gas) + 22 admin setup txs (`~1.25M` gas) × 25 gwei × 3 ≈ `0.18 AVAX` → fund **0.25 AVAX**.
- `registerClaim` (`126,760` gas × 150 × 25 gwei × 3) = `1.426 AVAX` → fund **1.45 AVAX** per hospital.
- `recordAnalysis` (`55,790` gas × 150 × 25 gwei × 3) = `0.628 AVAX` → fund **0.65 AVAX**.
- `recordDecision` (`33,702` gas × 150 × 25 gwei × 3) = `0.379 AVAX` → fund **0.40 AVAX**.
- `recordPatientResponse` (`32,250` gas × 150 × 25 gwei × 3) = `0.363 AVAX` → fund **0.40 AVAX**.

Faucet: https://core.app/tools/testnet-faucet/?subnet=c&token=c (or Avalanche Fuji faucet).

---

## 2. Fuji Deployment & Explorer Verification Commands

```bash
cd blockchain
npm run deploy:fuji
npx hardhat verify --network fuji <DEPLOYED_ADDRESS> <ADMIN_ADDRESS>
npm run check:fuji
npm run demo:fuji
```

---

## 3. Alternate Fuji RPC Endpoints (Failover)

If the primary RPC throttles during the live hackathon demo, switch `AVALANCHE_FUJI_RPC` (and backend `RPC_URL`) to one of:
1. Primary: `https://api.avax-test.network/ext/bc/C/rpc`
2. Fallback 1: `https://avalanche-fuji-c-chain-rpc.publicnode.com`
3. Fallback 2: `https://rpc.ankr.com/avalanche_fuji`

---

## 4. One-Command Local Fallback (< 2 Minutes)

If venue Wi-Fi or Fuji RPC goes down:
1. **Terminal 1 (Hardhat Node):**
   ```bash
   cd blockchain && npx hardhat node
   ```
2. **Terminal 2 (Deploy + Verify + Demo):**
   ```bash
   cd blockchain && npm run deploy:local && npm run check:local && npm run demo:local
   ```
3. **Point Backend (`backend/.env`):**
   ```env
   RPC_URL=http://127.0.0.1:8545
   CHAIN_ID=31337
   CONTRACT_ADDRESS=0x5FbDB2315678afecb367f032d93F642f64180aa3
   ```

---

## 5. Leaked-Key Rotation Procedure

If any role private key (`AGENT`, `RELAYER`, `AUDITOR`, or `HOSPITAL_X`) is exposed:
1. Generate a fresh wallet and fund it with AVAX.
2. From `ADMIN` (`DEFAULT_ADMIN_ROLE`), revoke the compromised address:
   - `registry.revokeRole(ROLE_HASH, compromisedAddress)`
3. Grant the role to the new address:
   - `registry.grantRole(ROLE_HASH, newAddress)` (or `registerHospital(newAddress, hospitalId)` for hospitals).
4. Update `backend/.env` / `backend/hospital_keys.json` and restart FastAPI.
5. Re-run `npm run check:fuji` to confirm the old key is revoked and the new key is active.
