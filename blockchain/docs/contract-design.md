# SehatChain AI — Smart Contract Design & Architecture

## Overview
The `SehatChainRegistry` contract serves as the decentralized, tamper-evident truth anchor for Khyber Pakhtunkhwa Sehat Card claims. Built on Solidity `0.8.24` and OpenZeppelin Contracts v5.0, it enforces strict cryptographic state transitions, ceiling rate compliance, role-based permissions, and zero-PII data privacy.

---

## 1. Storage Layout & Packing Optimization

### Storage Layout Optimization Analysis
In EVM execution, storage is arranged in 32-byte (256-bit) slots. Writing to a zeroed storage slot (`SSTORE` cold write) costs 20,000 gas, whereas modifying a non-zero slot costs 2,900 to 5,000 gas. A naive struct layout without field ordering packs fields inefficiently, spanning up to 10 storage slots (320 bytes).

By strategically grouping fields of complementary byte sizes, `Claim` is compressed into exactly **5 storage slots** (160 bytes total).

```solidity
struct Claim {
    // === SLOT 0 (30 bytes used / 32 bytes) ===
    address hospital;        // 20 bytes (160 bits) - Submitting healthcare facility wallet
    uint16 packageCode;      //  2 bytes ( 16 bits) - Sehat Card package code (101-115)
    uint64 registeredAt;     //  8 bytes ( 64 bits) - Submission timestamp (valid for 584 billion years)
    // [2 bytes compiler padding]

    // === SLOT 1 (32 bytes used / 32 bytes) ===
    uint256 amountPkr;       // 32 bytes (256 bits) - Claim billed amount in PKR

    // === SLOT 2 (32 bytes used / 32 bytes) ===
    bytes32 fingerprint;     // 32 bytes (256 bits) - SHA-256 hash of canonical claim JSON

    // === SLOT 3 (32 bytes used / 32 bytes) ===
    bytes32 analysisHash;    // 32 bytes (256 bits) - SHA-256 hash of AI analysis report

    // === SLOT 4 (11 bytes used / 32 bytes) ===
    uint8 status;            //  1 byte  (  8 bits) - Claim lifecycle status (0-5)
    uint8 riskScore;         //  1 byte  (  8 bits) - AI fraud score (0-100)
    int8 patientConfirmed;   //  1 byte  (  8 bits) - -1: Unanswered, 0: Disputed, 1: Confirmed
    uint64 updatedAt;        //  8 bytes ( 64 bits) - Last modification timestamp
    // [21 bytes compiler padding]
}
```

### Slot Transition Dynamics
- **`registerClaim`:** Writes Slot 0, Slot 1, Slot 2, and Slot 4 (initial status, `patientConfirmed = -1`, `updatedAt = block.timestamp`). Slot 3 (`analysisHash`) remains uninitialized `bytes32(0)` (0 gas write cost).
- **`recordAnalysis`:** Writes Slot 3 (`analysisHash`) and updates Slot 4 (`status`, `riskScore`, `updatedAt`). Because `status`, `riskScore`, and `updatedAt` share Slot 4, the EVM updates all three in a single `SSTORE` operation.
- **`recordPatientResponse`:** Updates Slot 4 (`patientConfirmed`, conditionally `status`, `updatedAt`) in a single `SSTORE` operation.
- **`recordDecision`:** Updates Slot 4 (`status`, `updatedAt`) in a single `SSTORE` operation.

This layout eliminates unnecessary cold slot allocations and minimizes write gas across the entire claim lifecycle.

---

## 2. Storage Mappings

```solidity
// Primary claim registry mapping claimId (bytes32 UUIDv4) to Claim struct
mapping(bytes32 => Claim) private _claims;

// Package ceiling rates in whole PKR: packageCode (e.g. 101) => rate in PKR (e.g. 85,000)
mapping(uint16 => uint256) public packageRate;

// Authorized hospital wallet mapping: hospital address => hospitalId (bytes32 UUIDv4)
mapping(address => bytes32) public hospitalIdOf;
```

*Note: Storage arrays (`Claim[]` or `bytes32[]`) are strictly omitted. Unbounded arrays incur unbounded gas risks during state iterations and introduce front-running and DoS vectors. All claim historical indices are reconstructed from EVM logs.*

---

## 3. Access Control & Role Hierarchy

The contract inherits OpenZeppelin's `AccessControl` standard:

```solidity
bytes32 public constant DEFAULT_ADMIN_ROLE = 0x00; // OpenZeppelin Default Admin
bytes32 public constant HOSPITAL_ROLE      = keccak256("HOSPITAL_ROLE");
bytes32 public constant AGENT_ROLE         = keccak256("AGENT_ROLE");
bytes32 public constant RELAYER_ROLE       = keccak256("RELAYER_ROLE");
bytes32 public constant AUDITOR_ROLE       = keccak256("AUDITOR_ROLE");
```

### Role Administration
- `DEFAULT_ADMIN_ROLE` is assigned to the deployer wallet upon construction.
- `DEFAULT_ADMIN_ROLE` is the admin role for `HOSPITAL_ROLE`, `AGENT_ROLE`, `RELAYER_ROLE`, and `AUDITOR_ROLE`.
- Only `DEFAULT_ADMIN_ROLE` can invoke `grantRole`, `revokeRole`, `registerHospital`, and `setPackageRate`.

---

## 4. Custom Errors Catalogue

Solidity 0.8.24 custom errors provide clear revert semantics with minimal gas overhead:

```solidity
/// @dev Thrown when attempting to register a claim with an ID that already exists.
error ClaimExists(bytes32 claimId);

/// @dev Thrown when querying or updating a claim that does not exist in storage.
error ClaimNotFound(bytes32 claimId);

/// @dev Thrown when a zero-value parameter is provided where a non-zero value is required.
error ZeroValue();

/// @dev Thrown when a specified package code has no registered ceiling rate or does not exist.
error UnknownPackage(uint16 packageCode);

/// @dev Thrown when a claim amount exceeds the registered package ceiling rate.
error AmountAboveRate(uint256 amountPkr, uint256 maxRatePkr);

/// @dev Thrown when an invalid status transition is attempted on a claim.
error InvalidTransition(uint8 currentStatus, uint8 targetStatus);

/// @dev Thrown when an auditor submits an illegal decision code (must be 3, 4, or 5).
error InvalidDecision(uint8 decision);

/// @dev Thrown when an unregistered hospital wallet attempts to submit a claim.
error HospitalNotRegistered(address caller);
```

---

## 5. Event Specifications

All critical state transitions emit indexed events for off-chain querying and indexer sync:

```solidity
/// @notice Emitted when a hospital wallet is mapped to a hospitalId.
event HospitalRegistered(
    address indexed wallet,
    bytes32 indexed hospitalId
);

/// @notice Emitted when a package ceiling rate is registered or updated.
event PackageRateSet(
    uint16 indexed packageCode,
    uint256 ratePkr
);

/// @notice Emitted when a hospital successfully registers a new claim.
event ClaimRegistered(
    bytes32 indexed claimId,
    address indexed hospital,
    bytes32 indexed hospitalId,
    uint16 packageCode,
    uint256 amountPkr,
    bytes32 fingerprint
);

/// @notice Emitted when the AI agent records risk scoring and analysis digest.
event AnalysisRecorded(
    bytes32 indexed claimId,
    uint8 riskScore,
    bytes32 analysisHash,
    uint8 newStatus
);

/// @notice Emitted when a patient response is submitted by the relayer.
event PatientResponded(
    bytes32 indexed claimId,
    bool confirmed,
    uint8 newStatus
);

/// @notice Emitted when a human auditor records a final decision or manual escalation.
event DecisionRecorded(
    bytes32 indexed claimId,
    address indexed auditor,
    uint8 decision,
    bytes32 reasonHash
);

/// @notice Emitted on every status transition of a claim.
event StatusChanged(
    bytes32 indexed claimId,
    uint8 indexed fromStatus,
    uint8 indexed toStatus
);
```

---

## 6. Detailed Function Specifications

### 6.1 `registerHospital`
```solidity
function registerHospital(address wallet, bytes32 hospitalId) external onlyRole(DEFAULT_ADMIN_ROLE);
```
- **Access:** `DEFAULT_ADMIN_ROLE` only.
- **Preconditions:**
  - `wallet != address(0)`, reverts `ZeroValue()`.
  - `hospitalId != bytes32(0)`, reverts `ZeroValue()`.
  - `hospitalIdOf[wallet] == bytes32(0)`, reverts `ZeroValue()`.
- **State Changes:**
  - `hospitalIdOf[wallet] = hospitalId;`
  - `_grantRole(HOSPITAL_ROLE, wallet);`
- **Events:** `HospitalRegistered(wallet, hospitalId)`.
- **Gas Estimate:** ~48,000 gas.

### 6.2 `setPackageRate`
```solidity
function setPackageRate(uint16 code, uint256 ratePkr) external onlyRole(DEFAULT_ADMIN_ROLE);
```
- **Access:** `DEFAULT_ADMIN_ROLE` only.
- **Preconditions:**
  - `code != 0`, reverts `ZeroValue()`.
  - `ratePkr > 0`, reverts `ZeroValue()`.
- **State Changes:**
  - `packageRate[code] = ratePkr;`
- **Events:** `PackageRateSet(code, ratePkr)`.
- **Gas Estimate:** ~29,000 gas (cold write) / ~5,000 gas (update).

### 6.3 `registerClaim`
```solidity
function registerClaim(
    bytes32 claimId,
    uint16 packageCode,
    uint256 amountPkr,
    bytes32 fingerprint
) external onlyRole(HOSPITAL_ROLE);
```
- **Access:** `HOSPITAL_ROLE` only.
- **Preconditions:**
  - `claimId != bytes32(0)` and `fingerprint != bytes32(0)` and `amountPkr > 0`, reverts `ZeroValue()`.
  - `_claims[claimId].status == 0 (NONE)`, reverts `ClaimExists(claimId)`.
  - `bytes32 hospitalId = hospitalIdOf[msg.sender]; hospitalId != 0`, reverts `HospitalNotRegistered(msg.sender)`.
  - `uint256 maxRate = packageRate[packageCode]; maxRate > 0`, reverts `UnknownPackage(packageCode)`.
  - `amountPkr <= maxRate`, reverts `AmountAboveRate(amountPkr, maxRate)`.
- **State Changes:**
  - Allocates `Claim` in `_claims[claimId]` with:
    - `hospital = msg.sender`
    - `packageCode = packageCode`
    - `registeredAt = uint64(block.timestamp)`
    - `amountPkr = amountPkr`
    - `fingerprint = fingerprint`
    - `status = 1 (SUBMITTED)`
    - `riskScore = 0`
    - `analysisHash = bytes32(0)`
    - `patientConfirmed = -1`
    - `updatedAt = uint64(block.timestamp)`
- **Events:**
  - `ClaimRegistered(claimId, msg.sender, hospitalId, packageCode, amountPkr, fingerprint)`
  - `StatusChanged(claimId, 0, 1)`
- **Gas Estimate:** ~92,000 gas.

### 6.4 `recordAnalysis`
```solidity
function recordAnalysis(
    bytes32 claimId,
    uint8 riskScore,
    bytes32 analysisHash
) external onlyRole(AGENT_ROLE);
```
- **Access:** `AGENT_ROLE` only.
- **Preconditions:**
  - `claimId != bytes32(0)` and `analysisHash != bytes32(0)`, reverts `ZeroValue()`.
  - `riskScore <= 100`, reverts `ZeroValue()`.
  - Claim exists: `_claims[claimId].status != 0`, reverts `ClaimNotFound(claimId)`.
  - Current status must be `1 (SUBMITTED)`, reverts `InvalidTransition(currentStatus, targetStatus)`.
- **State Changes:**
  - Determine `targetStatus`: `riskScore >= 80 ? 5 (ESCALATED) : 2 (UNDER_REVIEW)`.
  - `claim.analysisHash = analysisHash;`
  - `claim.riskScore = riskScore;`
  - `claim.status = targetStatus;`
  - `claim.updatedAt = uint64(block.timestamp);`
- **Events:**
  - `AnalysisRecorded(claimId, riskScore, analysisHash, targetStatus)`
  - `StatusChanged(claimId, 1, targetStatus)`
- **Gas Estimate:** ~42,000 gas.

### 6.5 `recordPatientResponse`
```solidity
function recordPatientResponse(
    bytes32 claimId,
    bool confirmed
) external onlyRole(RELAYER_ROLE);
```
- **Access:** `RELAYER_ROLE` only.
- **Preconditions:**
  - `claimId != bytes32(0)`, reverts `ZeroValue()`.
  - Claim exists: `_claims[claimId].status != 0`, reverts `ClaimNotFound(claimId)`.
  - Response must not already be recorded: `claim.patientConfirmed == -1`, reverts `InvalidTransition(currentStatus, currentStatus)`.
  - Current status must be non-terminal: `currentStatus != 3 && currentStatus != 4`, reverts `InvalidTransition(currentStatus, currentStatus)`.
- **State Changes:**
  - `claim.patientConfirmed = confirmed ? 1 : 0;`
  - `claim.updatedAt = uint64(block.timestamp);`
  - If `!confirmed` and (`currentStatus == 1` or `currentStatus == 2`):
    - `claim.status = 5 (ESCALATED);`
- **Events:**
  - `PatientResponded(claimId, confirmed, claim.status)`
  - If escalated: `StatusChanged(claimId, currentStatus, 5)`
- **Gas Estimate:** ~32,000 gas.

### 6.6 `recordDecision`
```solidity
function recordDecision(
    bytes32 claimId,
    uint8 decision,
    bytes32 reasonHash
) external onlyRole(AUDITOR_ROLE);
```
- **Access:** `AUDITOR_ROLE` only.
- **Preconditions:**
  - `claimId != bytes32(0)` and `reasonHash != bytes32(0)`, reverts `ZeroValue()`.
  - `decision` must be in `{3 (APPROVED), 4 (REJECTED), 5 (ESCALATED)}`, reverts `InvalidDecision(decision)`.
  - Claim exists: `_claims[claimId].status != 0`, reverts `ClaimNotFound(claimId)`.
  - If `decision == 3` or `decision == 4`: current status must be `2 (UNDER_REVIEW)` or `5 (ESCALATED)`, reverts `InvalidTransition(currentStatus, decision)`.
  - If `decision == 5`: current status must be `1 (SUBMITTED)` or `2 (UNDER_REVIEW)`, reverts `InvalidTransition(currentStatus, decision)`.
- **State Changes:**
  - `claim.status = decision;`
  - `claim.updatedAt = uint64(block.timestamp);`
- **Events:**
  - `DecisionRecorded(claimId, msg.sender, decision, reasonHash)`
  - `StatusChanged(claimId, currentStatus, decision)`
- **Gas Estimate:** ~34,000 gas.

### 6.7 `verifyClaim`
```solidity
function verifyClaim(
    bytes32 claimId,
    bytes32 fingerprint
) external view returns (bool);
```
- **Access:** Public / Unrestricted `view`.
- **Logic:**
  - Returns `false` if `_claims[claimId].status == 0 (NONE)`.
  - Returns `true` if `_claims[claimId].fingerprint == fingerprint`, else `false`.
- **Gas:** 0 gas (view query).

### 6.8 `getClaim`
```solidity
function getClaim(
    bytes32 claimId
) external view returns (Claim memory);
```
- **Access:** Public / Unrestricted `view`.
- **Preconditions:**
  - `_claims[claimId].status != 0`, reverts `ClaimNotFound(claimId)`.
- **Logic:**
  - Returns full `Claim` struct from storage.
- **Gas:** 0 gas (view query).
