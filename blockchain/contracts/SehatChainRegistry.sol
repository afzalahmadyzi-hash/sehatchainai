// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {
    ISehatChainRegistry,
    STATUS_NONE,
    STATUS_SUBMITTED,
    STATUS_UNDER_REVIEW,
    STATUS_APPROVED,
    STATUS_REJECTED,
    STATUS_ESCALATED
} from "./ISehatChainRegistry.sol";

/**
 * @title SehatChainRegistry
 * @notice Tamper-evident registry for Khyber Pakhtunkhwa Sehat Card health-insurance claims.
 * @dev Implements ISehatChainRegistry with OpenZeppelin AccessControl.
 * Enforces strict zero-PII storage, package rate ceilings, and role-gated FSM transitions.
 * No payable functions and no external calls.
 */
contract SehatChainRegistry is AccessControl, ISehatChainRegistry {
    /// @notice Role assigned to registered hospital signing wallets.
    bytes32 public constant HOSPITAL_ROLE = keccak256("HOSPITAL_ROLE");

    /// @notice Role assigned to the backend AI scoring agent relayer.
    bytes32 public constant AGENT_ROLE = keccak256("AGENT_ROLE");

    /// @notice Role assigned to the backend citizen-response relayer.
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");

    /// @notice Role assigned to certified human auditors.
    bytes32 public constant AUDITOR_ROLE = keccak256("AUDITOR_ROLE");

    /// @dev Mapping from claimId (UUIDv4 as bytes32) to packed Claim struct.
    mapping(bytes32 => Claim) private _claims;

    /// @inheritdoc ISehatChainRegistry
    mapping(uint16 => uint256) public override packageRate;

    /// @inheritdoc ISehatChainRegistry
    mapping(address => bytes32) public override hospitalIdOf;

    /**
     * @notice Initializes the registry and grants DEFAULT_ADMIN_ROLE to `admin`.
     * @param admin Address receiving DEFAULT_ADMIN_ROLE.
     */
    constructor(address admin) {
        if (admin == address(0)) revert ZeroValue();
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    /// @inheritdoc ISehatChainRegistry
    function registerHospital(
        address wallet,
        bytes32 hospitalId
    ) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        if (wallet == address(0) || hospitalId == bytes32(0)) revert ZeroValue();
        hospitalIdOf[wallet] = hospitalId;
        _grantRole(HOSPITAL_ROLE, wallet);
        emit HospitalRegistered(wallet, hospitalId);
    }

    /// @inheritdoc ISehatChainRegistry
    function setPackageRate(
        uint16 code,
        uint256 ratePkr
    ) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        if (code == 0 || ratePkr == 0) revert ZeroValue();
        packageRate[code] = ratePkr;
        emit PackageRateSet(code, ratePkr);
    }

    /// @inheritdoc ISehatChainRegistry
    function registerClaim(
        bytes32 claimId,
        uint16 packageCode,
        uint256 amountPkr,
        bytes32 fingerprint
    ) external override onlyRole(HOSPITAL_ROLE) {
        bytes32 hospId = hospitalIdOf[msg.sender];
        if (hospId == bytes32(0)) revert HospitalNotRegistered(msg.sender);
        if (claimId == bytes32(0) || fingerprint == bytes32(0) || amountPkr == 0) {
            revert ZeroValue();
        }
        if (_claims[claimId].status != STATUS_NONE) revert ClaimExists(claimId);

        uint256 maxRate = packageRate[packageCode];
        if (maxRate == 0) revert UnknownPackage(packageCode);
        if (amountPkr > maxRate) revert AmountAboveRate(amountPkr, maxRate);

        uint64 nowTs = uint64(block.timestamp);
        _claims[claimId] = Claim({
            hospital: msg.sender,
            packageCode: packageCode,
            registeredAt: nowTs,
            amountPkr: amountPkr,
            fingerprint: fingerprint,
            analysisHash: bytes32(0),
            status: STATUS_SUBMITTED,
            riskScore: 0,
            patientConfirmed: int8(-1),
            updatedAt: nowTs
        });

        emit ClaimRegistered(claimId, hospId, packageCode, amountPkr, fingerprint);
        emit StatusChanged(claimId, STATUS_NONE, STATUS_SUBMITTED);
    }

    /// @inheritdoc ISehatChainRegistry
    function recordAnalysis(
        bytes32 claimId,
        uint8 riskScore,
        bytes32 analysisHash
    ) external override onlyRole(AGENT_ROLE) {
        if (analysisHash == bytes32(0) || riskScore > 100) revert ZeroValue();

        Claim storage c = _claims[claimId];
        uint8 current = c.status;
        if (current == STATUS_NONE) revert ClaimNotFound(claimId);

        uint8 target = riskScore >= 80 ? STATUS_ESCALATED : STATUS_UNDER_REVIEW;
        if (current != STATUS_SUBMITTED) revert InvalidTransition(current, target);

        c.riskScore = riskScore;
        c.analysisHash = analysisHash;
        c.status = target;
        c.updatedAt = uint64(block.timestamp);

        emit AnalysisRecorded(claimId, riskScore, analysisHash);
        emit StatusChanged(claimId, STATUS_SUBMITTED, target);
    }

    /// @inheritdoc ISehatChainRegistry
    function recordPatientResponse(
        bytes32 claimId,
        bool confirmed
    ) external override onlyRole(RELAYER_ROLE) {
        Claim storage c = _claims[claimId];
        uint8 current = c.status;
        if (current == STATUS_NONE) revert ClaimNotFound(claimId);

        uint8 target = confirmed ? current : STATUS_ESCALATED;
        if (
            current != STATUS_SUBMITTED &&
            current != STATUS_UNDER_REVIEW &&
            current != STATUS_ESCALATED
        ) {
            revert InvalidTransition(current, target);
        }
        if (c.patientConfirmed != int8(-1)) {
            revert InvalidTransition(current, current);
        }

        c.patientConfirmed = confirmed ? int8(1) : int8(0);
        c.updatedAt = uint64(block.timestamp);

        emit PatientResponded(claimId, confirmed);

        if (!confirmed && current != STATUS_ESCALATED) {
            c.status = STATUS_ESCALATED;
            emit StatusChanged(claimId, current, STATUS_ESCALATED);
        }
    }

    /// @inheritdoc ISehatChainRegistry
    function recordDecision(
        bytes32 claimId,
        uint8 decision,
        bytes32 reasonHash
    ) external override onlyRole(AUDITOR_ROLE) {
        if (
            decision != STATUS_APPROVED &&
            decision != STATUS_REJECTED &&
            decision != STATUS_ESCALATED
        ) {
            revert InvalidDecision(decision);
        }
        if (reasonHash == bytes32(0)) revert ZeroValue();

        Claim storage c = _claims[claimId];
        uint8 current = c.status;
        if (current == STATUS_NONE) revert ClaimNotFound(claimId);

        bool allowed = false;
        if (decision == STATUS_ESCALATED) {
            allowed = (current == STATUS_SUBMITTED || current == STATUS_UNDER_REVIEW);
        } else {
            // APPROVED (3) or REJECTED (4) allowed only from UNDER_REVIEW (2) or ESCALATED (5)
            allowed = (current == STATUS_UNDER_REVIEW || current == STATUS_ESCALATED);
        }

        if (!allowed) revert InvalidTransition(current, decision);

        c.status = decision;
        c.updatedAt = uint64(block.timestamp);

        emit DecisionRecorded(claimId, decision, reasonHash);
        emit StatusChanged(claimId, current, decision);
    }

    /// @inheritdoc ISehatChainRegistry
    function verifyClaim(
        bytes32 claimId,
        bytes32 fingerprint
    ) external view override returns (bool) {
        Claim storage c = _claims[claimId];
        return c.status != STATUS_NONE && c.fingerprint == fingerprint;
    }

    /// @inheritdoc ISehatChainRegistry
    function getClaim(bytes32 claimId) external view override returns (Claim memory) {
        Claim storage c = _claims[claimId];
        if (c.status == STATUS_NONE) revert ClaimNotFound(claimId);
        return c;
    }
}
