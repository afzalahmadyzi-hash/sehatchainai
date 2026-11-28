// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

// =========================================================================
// STATUS CONSTANTS (File-Level)
// =========================================================================

/// @dev Status 0: Uninitialized claim record
uint8 constant STATUS_NONE = 0;

/// @dev Status 1: Claim registered on-chain by authorized hospital
uint8 constant STATUS_SUBMITTED = 1;

/// @dev Status 2: AI analysis complete with low/medium risk (riskScore < 80); queued for routine review
uint8 constant STATUS_UNDER_REVIEW = 2;

/// @dev Status 3: Reimbursement approved by certified human auditor (Terminal state)
uint8 constant STATUS_APPROVED = 3;

/// @dev Status 4: Claim rejected by certified human auditor (Terminal state)
uint8 constant STATUS_REJECTED = 4;

/// @dev Status 5: Flagged for mandatory senior investigation (AI score >= 80, patient dispute, or auditor flag)
uint8 constant STATUS_ESCALATED = 5;

/**
 * @title ISehatChainRegistry
 * @notice Formal interface specification for the SehatChain AI claims registry on Avalanche.
 * @dev Enforces role-based state transitions, package ceiling rate validation, and zero-PII data privacy.
 * Built for Team1 - Avalanche Basecamp Hackathon (GIKI, 27–28 Nov 2026).
 */
interface ISehatChainRegistry {
    // =========================================================================
    // DATA STRUCTS
    // =========================================================================

    /**
     * @notice Storage-packed claim record (occupies exactly 5 EVM storage slots / 160 bytes).
     * @param hospital Submitting hospital wallet address (Slot 0: 20 bytes)
     * @param packageCode Sehat Card package code 101–115 (Slot 0: 2 bytes)
     * @param registeredAt Unix timestamp of initial submission (Slot 0: 8 bytes)
     * @param amountPkr Claim reimbursement requested in PKR (Slot 1: 32 bytes)
     * @param fingerprint SHA-256 hash of canonical claim JSON metadata (Slot 2: 32 bytes)
     * @param analysisHash SHA-256 hash of off-chain AI analysis output (Slot 3: 32 bytes)
     * @param status Current lifecycle status enum 0–5 (Slot 4: 1 byte)
     * @param riskScore AI fraud assessment score 0–100 (Slot 4: 1 byte)
     * @param patientConfirmed Patient verification response (-1: None, 0: Disputed, 1: Confirmed) (Slot 4: 1 byte)
     * @param updatedAt Unix timestamp of latest state transition (Slot 4: 8 bytes)
     */
    struct Claim {
        address hospital;
        uint16 packageCode;
        uint64 registeredAt;
        uint256 amountPkr;
        bytes32 fingerprint;
        bytes32 analysisHash;
        uint8 status;
        uint8 riskScore;
        int8 patientConfirmed;
        uint64 updatedAt;
    }

    // =========================================================================
    // CUSTOM ERRORS
    // =========================================================================

    /// @notice Thrown when attempting to register a claimId that already exists.
    error ClaimExists(bytes32 claimId);

    /// @notice Thrown when attempting to access or modify a non-existent claim.
    error ClaimNotFound(bytes32 claimId);

    /// @notice Thrown when a zero address, zero bytes32, or zero amount is provided where prohibited.
    error ZeroValue();

    /// @notice Thrown when a package code has not been registered or has a rate of zero.
    error UnknownPackage(uint16 packageCode);

    /// @notice Thrown when the billed amount exceeds the registered package ceiling rate.
    error AmountAboveRate(uint256 amountPkr, uint256 maxRatePkr);

    /// @notice Thrown when an illegal state transition is attempted on a claim.
    error InvalidTransition(uint8 currentStatus, uint8 targetStatus);

    /// @notice Thrown when an auditor submits an invalid decision code (must be 3, 4, or 5).
    error InvalidDecision(uint8 decision);

    /// @notice Thrown when a caller without a registered hospitalId attempts hospital actions.
    error HospitalNotRegistered(address caller);

    // =========================================================================
    // EVENTS
    // =========================================================================

    /**
     * @notice Emitted when a hospital wallet is mapped to a hospitalId.
     * @param wallet The hospital signing wallet address.
     * @param hospitalId The bytes32 identifier of the hospital entity.
     */
    event HospitalRegistered(address indexed wallet, bytes32 indexed hospitalId);

    /**
     * @notice Emitted when a ceiling reimbursement rate is set for a package code.
     * @param packageCode The package code (101–115).
     * @param ratePkr The maximum allowable reimbursement amount in whole PKR.
     */
    event PackageRateSet(uint16 indexed packageCode, uint256 ratePkr);

    /**
     * @notice Emitted when a new claim is registered on-chain.
     * @param claimId The unique bytes32 identifier of the claim.
     * @param hospitalId The unique bytes32 identifier of the hospital.
     * @param packageCode The procedure package code (101–115).
     * @param amountPkr The requested reimbursement amount in PKR.
     * @param fingerprint The canonical SHA-256 hash of the claim record.
     */
    event ClaimRegistered(
        bytes32 indexed claimId,
        bytes32 indexed hospitalId,
        uint16 packageCode,
        uint256 amountPkr,
        bytes32 fingerprint
    );

    /**
     * @notice Emitted when AI risk scoring and analysis digest are recorded.
     * @param claimId The claim identifier.
     * @param riskScore The risk score integer (0–100).
     * @param analysisHash The SHA-256 hash of the canonical AI analysis payload.
     */
    event AnalysisRecorded(bytes32 indexed claimId, uint8 riskScore, bytes32 analysisHash);

    /**
     * @notice Emitted when patient verification response is relayed.
     * @param claimId The claim identifier.
     * @param confirmed True if patient confirmed treatment; false if disputed.
     */
    event PatientResponded(bytes32 indexed claimId, bool confirmed);

    /**
     * @notice Emitted when a human auditor records a verdict or manual escalation.
     * @param claimId The claim identifier.
     * @param decision The decision code (3 = APPROVED, 4 = REJECTED, 5 = ESCALATED).
     * @param reasonHash The SHA-256 hash of claim_id|decision|reason_text.
     */
    event DecisionRecorded(bytes32 indexed claimId, uint8 decision, bytes32 reasonHash);

    /**
     * @notice Emitted whenever a claim transitions from one status to another.
     * @param claimId The claim identifier.
     * @param fromStatus The previous status code.
     * @param toStatus The new status code.
     */
    event StatusChanged(bytes32 indexed claimId, uint8 fromStatus, uint8 toStatus);

    // =========================================================================
    // EXTERNAL FUNCTIONS
    // =========================================================================

    /**
     * @notice Registers a hospital wallet and maps it to a unique hospitalId.
     * @dev Only callable by DEFAULT_ADMIN_ROLE.
     * @param wallet The hospital signing address.
     * @param hospitalId The UUIDv4 identifier of the hospital formatted as bytes32.
     */
    function registerHospital(address wallet, bytes32 hospitalId) external;

    /**
     * @notice Sets or updates the ceiling reimbursement rate in PKR for a package code.
     * @dev Only callable by DEFAULT_ADMIN_ROLE.
     * @param code The package code (e.g. 101 to 115).
     * @param ratePkr The maximum allowable reimbursement rate in PKR.
     */
    function setPackageRate(uint16 code, uint256 ratePkr) external;

    /**
     * @notice Registers a new claim on-chain with SUBMITTED status.
     * @dev Only callable by HOSPITAL_ROLE.
     * Reverts on duplicate, zero id/fingerprint, unknown package, or amount > rate.
     * @param claimId The unique claim identifier (UUIDv4 as bytes32).
     * @param packageCode The procedure package code.
     * @param amountPkr The billed reimbursement amount in PKR.
     * @param fingerprint The canonical SHA-256 fingerprint of the off-chain record.
     */
    function registerClaim(
        bytes32 claimId,
        uint16 packageCode,
        uint256 amountPkr,
        bytes32 fingerprint
    ) external;

    /**
     * @notice Records AI risk score and analysis digest.
     * @dev Only callable by AGENT_ROLE. Claim must be in SUBMITTED status.
     * Transitions claim to UNDER_REVIEW (score < 80) or ESCALATED (score >= 80).
     * @param claimId The claim identifier.
     * @param riskScore The fraud score from 0 to 100.
     * @param analysisHash The SHA-256 digest of the AI analysis report.
     */
    function recordAnalysis(
        bytes32 claimId,
        uint8 riskScore,
        bytes32 analysisHash
    ) external;

    /**
     * @notice Records patient verification response via backend relayer.
     * @dev Only callable by RELAYER_ROLE. If confirmed is false, triggers escalation.
     * @param claimId The claim identifier.
     * @param confirmed True if patient confirms admission/treatment, false if disputed.
     */
    function recordPatientResponse(bytes32 claimId, bool confirmed) external;

    /**
     * @notice Records certified human auditor decision.
     * @dev Only callable by AUDITOR_ROLE. Decisions: 3 (APPROVED), 4 (REJECTED), 5 (ESCALATED).
     * @param claimId The claim identifier.
     * @param decision The target decision status.
     * @param reasonHash The SHA-256 hash of claim_id|decision|reason_text.
     */
    function recordDecision(
        bytes32 claimId,
        uint8 decision,
        bytes32 reasonHash
    ) external;

    /**
     * @notice Verifies whether a given claim fingerprint matches on-chain state.
     * @param claimId The claim identifier.
     * @param fingerprint The SHA-256 hash to verify.
     * @return True if claim exists and fingerprint matches exactly, false otherwise.
     */
    function verifyClaim(bytes32 claimId, bytes32 fingerprint) external view returns (bool);

    /**
     * @notice Retrieves the full on-chain Claim record.
     * @param claimId The claim identifier.
     * @return The Claim struct stored in contract state.
     */
    function getClaim(bytes32 claimId) external view returns (Claim memory);

    /**
     * @notice Returns the ceiling reimbursement rate in PKR for a package code.
     * @param code The package code.
     * @return The rate in PKR.
     */
    function packageRate(uint16 code) external view returns (uint256);

    /**
     * @notice Returns the registered hospitalId for a given hospital wallet address.
     * @param wallet The hospital wallet address.
     * @return The bytes32 hospitalId.
     */
    function hospitalIdOf(address wallet) external view returns (bytes32);
}
