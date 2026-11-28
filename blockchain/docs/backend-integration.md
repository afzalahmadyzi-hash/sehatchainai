# SehatChain AI — Backend Integration Guide (Web3.py)

## Overview
This document specifies the EVM interface, serialization standards, transaction patterns, and event parsing rules for the Python FastAPI backend (`app/blockchain/`).

---

## 1. Function Selectors (4-Byte Keccak-256)

Every EVM contract function is identified by the first 4 bytes of the Keccak-256 hash of its canonical signature (no spaces, standard types):

| Function Signature | 4-Byte Selector | Required Caller Role |
|---|:---:|:---:|
| `registerHospital(address,bytes32)` | `0x1ba57c9d` | `DEFAULT_ADMIN_ROLE` |
| `setPackageRate(uint16,uint256)` | `0x2bb890e8` | `DEFAULT_ADMIN_ROLE` |
| `registerClaim(bytes32,uint16,uint256,bytes32)` | `0xeabc5031` | `HOSPITAL_ROLE` |
| `recordAnalysis(bytes32,uint8,bytes32)` | `0x5c7d398c` | `AGENT_ROLE` |
| `recordPatientResponse(bytes32,bool)` | `0x8a862b9d` | `RELAYER_ROLE` |
| `recordDecision(bytes32,uint8,bytes32)` | `0x230d64ca` | `AUDITOR_ROLE` |
| `verifyClaim(bytes32,bytes32)` | `0x84e44e1f` | Public (View) |
| `getClaim(bytes32)` | `0xc9100bcb` | Public (View) |

---

## 2. Event Signatures & Topics (32-Byte Keccak-256)

Event logs store the 32-byte hash of the canonical event signature in `topics[0]`:

| Event Signature | Topic 0 (`keccak256`) | Indexed Parameters |
|---|:---:|:---|
| `HospitalRegistered(address,bytes32)` | `0x2b29e1f722682f21305c1e5db2941bc4c32b720304e8d43e13a63049982a1e70` | `wallet` (`topics[1]`), `hospitalId` (`topics[2]`) |
| `PackageRateSet(uint16,uint256)` | `0x41d27a989876d9f1b823bedcff7b03d0de36e74f7a5dcc146aa2afc7ebaacfee` | `packageCode` (`topics[1]`) |
| `ClaimRegistered(bytes32,bytes32,uint16,uint256,bytes32)` | `0xf8f32ba65d64bf39af98b5412f18befff8d73cc48c918fd0b9bc6a305edf3cf6` | `claimId` (`topics[1]`), `hospitalId` (`topics[2]`) |
| `AnalysisRecorded(bytes32,uint8,bytes32)` | `0x25e86343b6a78d3f9a5c0dac2b040d44d7011009c3d8a67cc1e87ac2a5840041` | `claimId` (`topics[1]`) |
| `PatientResponded(bytes32,bool)` | `0xb6aaa071a1ea2b69d3f6027e31e3a5c73dc41e665a0b0784ed3fa36834ab8f10` | `claimId` (`topics[1]`) |
| `DecisionRecorded(bytes32,uint8,bytes32)` | `0xb1319a26b4f035e536e908d22a498f29e3882eaeea4164ac85a149950f9c63db` | `claimId` (`topics[1]`) |
| `StatusChanged(bytes32,uint8,uint8)` | `0x4d7781468081641aba2c04c3349fcf5830b9fedac1b7aaffabc1f1dc6b8883fb` | `claimId` (`topics[1]`), `fromStatus` (`topics[2]`), `toStatus` (`topics[3]`) |

---

## 3. ABI Artifact & Deployment Metadata Paths

### Contract ABI Export
The ABI JSON must be exported by Hardhat and referenced by the backend:
- File path: `blockchain/abi/SehatChainRegistry.json`
- Alternatively accessible from compiled artifacts at: `blockchain/artifacts/contracts/SehatChainRegistry.sol/SehatChainRegistry.json`

### Deployment Manifest Schema
Deployment scripts generate a network manifest at `deployments/<network>.json` (e.g., `deployments/fuji.json` or `deployments/localhost.json`).

```json
{
  "network": "fuji",
  "chainId": 43113,
  "contractAddress": "0x4b78c8a14b3d8816c21e51f855d4911e3b2e7960",
  "deployerAddress": "0x51908F598A5e0a8f1A3bAbFa6DF76F9704daD072",
  "deployBlock": 36814200,
  "deployedAt": "2026-11-27T09:15:00Z",
  "compiler": {
    "version": "0.8.24",
    "optimizerRuns": 200
  }
}
```

---

## 4. Worked Bytes32 Serialization Examples (Python)

### 4.1 UUID to Bytes32 Encoding
Per the binding shared context, UUIDv4 strings (128-bit) must be left-padded with zeros to produce 64 hex characters (32 bytes):
$$\text{bytes32} = \text{"0x"} + \text{uuid.hex.rjust}(64, "0")$$

```python
import uuid

def uuid_to_bytes32(val: str | uuid.UUID) -> bytes:
    """Converts a standard UUIDv4 into 32-byte big-endian representation."""
    if isinstance(val, str):
        u = uuid.UUID(val)
    else:
        u = val
    # Big-endian 32-byte array: 16 null bytes followed by 16 UUID bytes
    return b"\x00" * 16 + u.bytes

# Worked Example:
test_uuid = uuid.UUID("7d953a94-4d87-43f1-b956-6f17e38e64c2")
test_bytes32 = uuid_to_bytes32(test_uuid)
test_hex = "0x" + test_bytes32.hex()
# Result: 0x000000000000000000000000000000007d953a944d8743f1b9566f17e38e64c2
```

### 4.2 Canonical Fingerprint Hashing
The claim fingerprint is the SHA-256 digest of a strictly canonical JSON payload (keys sorted alphabetically, no whitespace outside strings):

```python
import hashlib
import json

def compute_claim_fingerprint(claim_data: dict) -> bytes:
    """
    Computes deterministic SHA-256 fingerprint from canonical JSON.
    Fields included:
      claim_id, hospital_id, patient_ref, family_ref, package_code,
      diagnosis_code, admit_date, discharge_date, claim_amount_pkr, document_hash
    """
    canonical_payload = {
        "admit_date": claim_data["admit_date"],
        "claim_amount_pkr": int(claim_data["claim_amount_pkr"]),
        "claim_id": str(claim_data["claim_id"]),
        "diagnosis_code": str(claim_data["diagnosis_code"]),
        "discharge_date": claim_data["discharge_date"],
        "document_hash": str(claim_data["document_hash"]),
        "family_ref": str(claim_data["family_ref"]),
        "hospital_id": str(claim_data["hospital_id"]),
        "package_code": int(claim_data["package_code"]),
        "patient_ref": str(claim_data["patient_ref"]),
    }
    
    canonical_json_str = json.dumps(canonical_payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical_json_str.encode("utf-8")).digest()
```

### 4.3 Reason Hash Encoding
Auditor decisions include a reason pre-image hash:
$$\text{reasonHash} = \text{SHA-256}(\text{claim\_id} + "|" + \text{decision} + "|" + \text{reason\_text})$$

```python
def compute_reason_hash(claim_id_str: str, decision: int, reason_text: str) -> bytes:
    raw_str = f"{claim_id_str}|{decision}|{reason_text}"
    return hashlib.sha256(raw_str.encode("utf-8")).digest()
```

---

## 5. Web3.py Write Call Implementations

Below is the standard transaction submission pattern for the backend service (`app/blockchain/client.py`).

### Client Initialization & Boilerplate
```python
from web3 import Web3
from eth_account import Account
import json
import os

# Connect to Avalanche Fuji or local Hardhat RPC
RPC_URL = os.getenv("BLOCKCHAIN_RPC_URL", "https://api.avax-test.network/ext/bc/C/rpc")
w3 = Web3(Web3.HTTPProvider(RPC_URL))

with open("blockchain/abi/SehatChainRegistry.json", "r") as f:
    CONTRACT_ABI = json.load(f)

CONTRACT_ADDRESS = os.getenv("CONTRACT_ADDRESS")
registry = w3.eth.contract(address=CONTRACT_ADDRESS, abi=CONTRACT_ABI)

def send_signed_tx(sender_key: str, contract_call):
    """Builds, signs, and broadcasts a contract transaction."""
    account = Account.from_key(sender_key)
    nonce = w3.eth.get_transaction_count(account.address, "pending")
    gas_price = w3.eth.gas_price
    
    tx = contract_call.build_transaction({
        "from": account.address,
        "nonce": nonce,
        "gasPrice": gas_price,
        "gas": 300000,
        "chainId": w3.eth.chain_id
    })
    
    signed = w3.eth.account.sign_transaction(tx, private_key=sender_key)
    tx_hash = w3.eth.send_raw_transaction(signed.rawTransaction)
    receipt = w3.eth.wait_for_transaction_receipt(tx_hash, timeout=60)
    return receipt
```

### 5.1 Hospital Registration (`registerHospital`)
```python
def register_hospital(admin_key: str, hospital_wallet: str, hospital_uuid: str):
    h_bytes32 = uuid_to_bytes32(hospital_uuid)
    call = registry.functions.registerHospital(
        Web3.to_checksum_address(hospital_wallet),
        h_bytes32
    )
    return send_signed_tx(admin_key, call)
```

### 5.2 Package Rate Configuration (`setPackageRate`)
```python
def set_package_rate(admin_key: str, package_code: int, rate_pkr: int):
    call = registry.functions.setPackageRate(package_code, rate_pkr)
    return send_signed_tx(admin_key, call)
```

### 5.3 Claim Submission (`registerClaim`)
```python
def register_claim(hospital_key: str, claim_uuid: str, package_code: int, amount_pkr: int, fingerprint_bytes: bytes):
    claim_id_b32 = uuid_to_bytes32(claim_uuid)
    call = registry.functions.registerClaim(
        claim_id_b32,
        package_code,
        amount_pkr,
        fingerprint_bytes
    )
    return send_signed_tx(hospital_key, call)
```

### 5.4 AI Risk Scoring (`recordAnalysis`)
```python
def record_analysis(agent_key: str, claim_uuid: str, risk_score: int, analysis_hash: bytes):
    claim_id_b32 = uuid_to_bytes32(claim_uuid)
    call = registry.functions.recordAnalysis(
        claim_id_b32,
        risk_score,
        analysis_hash
    )
    return send_signed_tx(agent_key, call)
```

### 5.5 Patient Response Relaying (`recordPatientResponse`)
```python
def record_patient_response(relayer_key: str, claim_uuid: str, confirmed: bool):
    claim_id_b32 = uuid_to_bytes32(claim_uuid)
    call = registry.functions.recordPatientResponse(
        claim_id_b32,
        confirmed
    )
    return send_signed_tx(relayer_key, call)
```

### 5.6 Auditor Decision (`recordDecision`)
```python
def record_decision(auditor_key: str, claim_uuid: str, decision: int, reason_hash: bytes):
    claim_id_b32 = uuid_to_bytes32(claim_uuid)
    call = registry.functions.recordDecision(
        claim_id_b32,
        decision,
        reason_hash
    )
    return send_signed_tx(auditor_key, call)
```

---

## 6. Querying Historical Events (`StatusChanged`)

To reconstruct claim history or verify state without storing arrays in EVM storage:

```python
def get_claim_status_history(claim_uuid: str, from_block: int):
    """
    Retrieves all StatusChanged events for a given claim starting from deployment block.
    """
    claim_id_b32 = uuid_to_bytes32(claim_uuid)
    
    event_filter = registry.events.StatusChanged.create_filter(
        from_block=from_block,
        to_block="latest",
        argument_filters={"claimId": claim_id_b32}
    )
    
    entries = event_filter.get_all_entries()
    history = []
    
    for entry in entries:
        history.append({
            "blockNumber": entry.blockNumber,
            "transactionHash": entry.transactionHash.hex(),
            "fromStatus": entry.args.fromStatus,
            "toStatus": entry.args.toStatus,
        })
        
    return history
```


---

## 6. Local Hardhat Deployment Addresses (Phase 1 — No Private Keys)

Generated by `scripts/deploy.ts` into `deployments/localhost.json` (`chainId: 31337`):

- **Contract (`SehatChainRegistry`)**: `0x5FbDB2315678afecb367f032d93F642f64180aa3` (Block `1`)
- **Admin (`DEFAULT_ADMIN_ROLE`)**: `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266`
- **Auditor (`AUDITOR_ROLE`)**: `0x70997970C51812dc3A010C7d01b50e0d17dc79C8`
- **AI Agent (`AGENT_ROLE`)**: `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`
- **Patient Relayer (`RELAYER_ROLE`)**: `0x90F79bf6EB2c4f870365E785982E1f101E93b906`
- **Demo Hospitals (`HOSPITAL_ROLE`)**:
  - KTH (`11111111-1111-1111-1111-111111111111`): `0x70997970C51812dc3A010C7d01b50e0d17dc79C8`
  - LRH (`22222222-2222-2222-2222-222222222222`): `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC`
  - HMC (`33333333-3333-3333-3333-333333333333`): `0x90F79bf6EB2c4f870365E785982E1f101E93b906`
  - PIC (`44444444-4444-4444-4444-444444444444`): `0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65`
