# SehatChain AI — Smart Contracts (`blockchain/`)

Solidity `0.8.24` Hardhat workspace for `SehatChainRegistry`, enforcing tamper-evident KP Sehat Card claim hashes, package ceiling rates, and role-gated state transitions.

## Commands

```bash
# Install dependencies
npm install

# Compile contracts
npx hardhat compile

# Run unit tests (with gas report)
REPORT_GAS=true npx hardhat test

# Run Solidity line & branch coverage
npx hardhat coverage

# Start local Hardhat node (Terminal 1)
npx hardhat node

# Deploy to local Hardhat node + export ABI & deployments/localhost.json (Terminal 2)
npm run deploy:local

# Run end-to-end smoke test on local node
npx hardhat run scripts/smoke.ts --network localhost
```
