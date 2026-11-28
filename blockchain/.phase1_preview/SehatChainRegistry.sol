// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title SehatChainRegistry
 * @notice Tamper-evident registry for Khyber Pakhtunkhwa Sehat Card claims.
 * Enforces strict on-chain validation, role-based transitions, and privacy preservation.
 * NO PII (patient names, CNICs, phone numbers, diagnosis text) is ever stored on-chain.
 */
contract SehatChainRegistry is AccessControl {
    bytes32 public constant HOSPITAL_ROLE = keccak256("HOSPITAL_ROLE");
    bytes32 public constant AUDITOR_ROLE = keccak256("AUDITOR_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");
    bytes32 public constant AGENT_ROLE = keccak256("AGENT_ROLE");

    // Statuses matching app specification
    uint8 public constant STATUS_NONE = 0;
    uint8 public constant STATUS_SUBMITTED = 1;
    uint8 public constant STATUS_UNDER_REVIEW = 2;
    uint8 public constant STATUS_APPROVED = 3;
    uint8 public constant STATUS_REJECTED = 4;
    uint8 public constant STATUS_ESCALATED = 5;

    struct ClaimRecord {
        bytes32 hospitalId;
        uint16 packageCode;
        uint256 amountPkr;
        bytes32 fingerprint;
        uint8 status;
        uint8 riskScore;
        bytes32 analysisHash;
        bytes32 reasonHash;
        bool patientConfirmed;
        bool hasPatientResponse;
    }

    // Mapping from hospital wallet address to hospitalId (bytes32)
    mapping(address => bytes32) public hospitalWallets;

    // Mapping from package code to ceiling rate in PKR
    mapping(uint16 => uint256) public packageRates;

    // Mapping from claimId to ClaimRecord
    mapping(bytes32 => ClaimRecord) private claims;

    // Events (history is read from events - no arrays in storage)
    event HospitalRegistered(address indexed wallet, bytes32 indexed hospitalId);
    event PackageRateSet(uint16 indexed code, uint256 ratePkr);
    event ClaimRegistered(
        bytes32 indexed claimId,
        bytes32 indexed hospitalId,
        uint16 packageCode,
        uint256 amountPkr,
        bytes32 fingerprint
    );
    event AnalysisRecorded(bytes32 indexed claimId, uint8 riskScore, bytes32 analysisHash);
    event PatientResponded(bytes32 indexed claimId, bool confirmed);
    event DecisionRecorded(bytes32 indexed claimId, uint8 decision, bytes32 reasonHash);
    event StatusChanged(bytes32 indexed claimId, uint8 fromStatus, uint8 toStatus);

    // Custom errors
    error ZeroAddress();
    error ZeroId();
    error ZeroFingerprint();
    error ClaimAlreadyExists(bytes32 claimId);
    error ClaimNotFound(bytes32 claimId);
    error HospitalNotRegistered(address wallet);
    error PackageNotFound(uint16 packageCode);
    error AmountExceedsPackageRate(uint256 amount, uint256 rate);
    error InvalidStatusTransition(uint8 currentStatus, uint8 targetStatus);
    error InvalidDecision(uint8 decision);
    error PatientResponseAlreadyRecorded(bytes32 claimId);

    constructor(address admin) {
        if (admin == address(0)) revert ZeroAddress();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    /**
     * @notice Registers a hospital wallet and its unique hospitalId.
     * @param wallet The hospital's signing wallet.
     * @param hospitalId Bytes32 representation of the hospital UUID.
     */
    function registerHospital(address wallet, bytes32 hospitalId) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (wallet == address(0)) revert ZeroAddress();
        if (hospitalId == bytes32(0)) revert ZeroId();

        hospitalWallets[wallet] = hospitalId;
        _grantRole(HOSPITAL_ROLE, wallet);

        emit HospitalRegistered(wallet, hospitalId);
    }

    /**
     * @notice Sets or updates the ceiling rate in PKR for a package code.
     * @param code Package code (e.g. 101 to 115).
     * @param ratePkr Ceiling amount in PKR (whole rupees).
     */
    function setPackageRate(uint16 code, uint256 ratePkr) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (code == 0) revert PackageNotFound(code);
        packageRates[code] = ratePkr;
        emit PackageRateSet(code, ratePkr);
    }

    /**
     * @notice Registers a new claim on-chain.
     * @dev Reverts on duplicate, zero id/fingerprint, unknown package, amount > rate.
     */
    function registerClaim(
        bytes32 claimId,
        uint16 packageCode,
        uint256 amountPkr,
        bytes32 fingerprint
    ) external onlyRole(HOSPITAL_ROLE) {
        if (claimId == bytes32(0)) revert ZeroId();
        if (fingerprint == bytes32(0)) revert ZeroFingerprint();
        if (claims[claimId].status != STATUS_NONE) revert ClaimAlreadyExists(claimId);

        bytes32 hospitalId = hospitalWallets[msg.sender];
        if (hospitalId == bytes32(0)) revert HospitalNotRegistered(msg.sender);

        uint256 rate = packageRates[packageCode];
        if (rate == 0) revert PackageNotFound(packageCode);
        if (amountPkr > rate) revert AmountExceedsPackageRate(amountPkr, rate);

        claims[claimId] = ClaimRecord({
            hospitalId: hospitalId,
            packageCode: packageCode,
            amountPkr: amountPkr,
            fingerprint: fingerprint,
            status: STATUS_SUBMITTED,
            riskScore: 0,
            analysisHash: bytes32(0),
            reasonHash: bytes32(0),
            patientConfirmed: false,
            hasPatientResponse: false
        });

        emit ClaimRegistered(claimId, hospitalId, packageCode, amountPkr, fingerprint);
        emit StatusChanged(claimId, STATUS_NONE, STATUS_SUBMITTED);
    }

    /**
     * @notice Records the AI analysis result and advances status.
     * @dev Transitions: SUBMITTED -> UNDER_REVIEW (score < 80) or ESCALATED (score >= 80).
     */
    function recordAnalysis(
        bytes32 claimId,
        uint8 riskScore,
        bytes32 analysisHash
    ) external onlyRole(AGENT_ROLE) {
        ClaimRecord storage claim = claims[claimId];
        uint8 current = claim.status;
        if (current == STATUS_NONE) revert ClaimNotFound(claimId);
        if (current != STATUS_SUBMITTED) revert InvalidStatusTransition(current, riskScore >= 80 ? STATUS_ESCALATED : STATUS_UNDER_REVIEW);

        claim.riskScore = riskScore;
        claim.analysisHash = analysisHash;

        uint8 targetStatus = (riskScore >= 80) ? STATUS_ESCALATED : STATUS_UNDER_REVIEW;
        claim.status = targetStatus;

        emit AnalysisRecorded(claimId, riskScore, analysisHash);
        emit StatusChanged(claimId, current, targetStatus);
    }

    /**
     * @notice Records the patient confirmation response submitted by relayer.
     * @dev If confirmed is false, triggers escalation if claim is in SUBMITTED or UNDER_REVIEW.
     */
    function recordPatientResponse(bytes32 claimId, bool confirmed) external onlyRole(RELAYER_ROLE) {
        ClaimRecord storage claim = claims[claimId];
        uint8 current = claim.status;
        if (current == STATUS_NONE) revert ClaimNotFound(claimId);
        if (claim.hasPatientResponse) revert PatientResponseAlreadyRecorded(claimId);

        claim.hasPatientResponse = true;
        claim.patientConfirmed = confirmed;

        emit PatientResponded(claimId, confirmed);

        if (!confirmed) {
            // Patient dispute triggers escalation from SUBMITTED or UNDER_REVIEW
            if (current == STATUS_SUBMITTED || current == STATUS_UNDER_REVIEW) {
                claim.status = STATUS_ESCALATED;
                emit StatusChanged(claimId, current, STATUS_ESCALATED);
            }
        }
    }

    /**
     * @notice Records human auditor final decision or manual escalation.
     * @dev Only auditor can APPROVE (3) or REJECT (4). Can also escalate (5).
     */
    function recordDecision(
        bytes32 claimId,
        uint8 decision,
        bytes32 reasonHash
    ) external onlyRole(AUDITOR_ROLE) {
        if (decision != STATUS_APPROVED && decision != STATUS_REJECTED && decision != STATUS_ESCALATED) {
            revert InvalidDecision(decision);
        }

        ClaimRecord storage claim = claims[claimId];
        uint8 current = claim.status;
        if (current == STATUS_NONE) revert ClaimNotFound(claimId);

        if (decision == STATUS_APPROVED || decision == STATUS_REJECTED) {
            // Can only decide claims that are UNDER_REVIEW or ESCALATED
            if (current != STATUS_UNDER_REVIEW && current != STATUS_ESCALATED) {
                revert InvalidStatusTransition(current, decision);
            }
        } else if (decision == STATUS_ESCALATED) {
            // Auditor manual escalation can happen from SUBMITTED or UNDER_REVIEW
            if (current != STATUS_SUBMITTED && current != STATUS_UNDER_REVIEW) {
                revert InvalidStatusTransition(current, decision);
            }
        }

        claim.status = decision;
        claim.reasonHash = reasonHash;

        emit DecisionRecorded(claimId, decision, reasonHash);
        emit StatusChanged(claimId, current, decision);
    }

    /**
     * @notice Verifies whether a given claim fingerprint matches on-chain state.
     */
    function verifyClaim(bytes32 claimId, bytes32 fingerprint) external view returns (bool) {
        ClaimRecord storage claim = claims[claimId];
        if (claim.status == STATUS_NONE) return false;
        return (claim.fingerprint == fingerprint);
    }

    /**
     * @notice Returns the full on-chain record for a given claim.
     */
    function getClaim(bytes32 claimId) external view returns (ClaimRecord memory) {
        ClaimRecord storage claim = claims[claimId];
        if (claim.status == STATUS_NONE) revert ClaimNotFound(claimId);
        return claim;
    }
}
