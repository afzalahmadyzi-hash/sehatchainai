// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "./ISehatChainRegistry.sol";

/**
 * @title SampleRegistry
 * @notice Minimal sample contract implementing ISehatChainRegistry to verify Hardhat compiler setup.
 * @dev NOTE: Full production SehatChainRegistry implementation is deferred to Phase 1 per development roadmap.
 */
contract SampleRegistry is ISehatChainRegistry {
    address public admin;
    mapping(uint16 => uint256) public override packageRate;
    mapping(address => bytes32) public override hospitalIdOf;
    mapping(bytes32 => Claim) private _claims;

    constructor() {
        admin = msg.sender;
    }

    modifier onlyAdmin() {
        if (msg.sender != admin) revert ZeroValue();
        _;
    }

    function registerHospital(address wallet, bytes32 hospitalId) external override onlyAdmin {
        if (wallet == address(0) || hospitalId == bytes32(0)) revert ZeroValue();
        hospitalIdOf[wallet] = hospitalId;
        emit HospitalRegistered(wallet, hospitalId);
    }

    function setPackageRate(uint16 code, uint256 ratePkr) external override onlyAdmin {
        if (code == 0 || ratePkr == 0) revert ZeroValue();
        packageRate[code] = ratePkr;
        emit PackageRateSet(code, ratePkr);
    }

    function registerClaim(
        bytes32 claimId,
        uint16 packageCode,
        uint256 amountPkr,
        bytes32 fingerprint
    ) external override {
        if (claimId == bytes32(0) || fingerprint == bytes32(0)) revert ZeroValue();
        if (_claims[claimId].status != STATUS_NONE) revert ClaimExists(claimId);
        
        bytes32 hospitalId = hospitalIdOf[msg.sender];
        if (hospitalId == bytes32(0)) revert HospitalNotRegistered(msg.sender);

        uint256 maxRate = packageRate[packageCode];
        if (maxRate == 0) revert UnknownPackage(packageCode);
        if (amountPkr > maxRate) revert AmountAboveRate(amountPkr, maxRate);

        _claims[claimId] = Claim({
            hospital: msg.sender,
            packageCode: packageCode,
            registeredAt: uint64(block.timestamp),
            amountPkr: amountPkr,
            fingerprint: fingerprint,
            analysisHash: bytes32(0),
            status: STATUS_SUBMITTED,
            riskScore: 0,
            patientConfirmed: -1,
            updatedAt: uint64(block.timestamp)
        });

        emit ClaimRegistered(claimId, hospitalId, packageCode, amountPkr, fingerprint);
        emit StatusChanged(claimId, STATUS_NONE, STATUS_SUBMITTED);
    }

    function recordAnalysis(
        bytes32 claimId,
        uint8 riskScore,
        bytes32 analysisHash
    ) external override {
        Claim storage c = _claims[claimId];
        if (c.status == STATUS_NONE) revert ClaimNotFound(claimId);
        uint8 targetStatus = riskScore >= 80 ? STATUS_ESCALATED : STATUS_UNDER_REVIEW;
        c.riskScore = riskScore;
        c.analysisHash = analysisHash;
        c.status = targetStatus;
        c.updatedAt = uint64(block.timestamp);
        emit AnalysisRecorded(claimId, riskScore, analysisHash);
        emit StatusChanged(claimId, STATUS_SUBMITTED, targetStatus);
    }

    function recordPatientResponse(bytes32 claimId, bool confirmed) external override {
        Claim storage c = _claims[claimId];
        if (c.status == STATUS_NONE) revert ClaimNotFound(claimId);
        c.patientConfirmed = confirmed ? int8(1) : int8(0);
        c.updatedAt = uint64(block.timestamp);
        emit PatientResponded(claimId, confirmed);
    }

    function recordDecision(
        bytes32 claimId,
        uint8 decision,
        bytes32 reasonHash
    ) external override {
        Claim storage c = _claims[claimId];
        if (c.status == STATUS_NONE) revert ClaimNotFound(claimId);
        if (decision != STATUS_APPROVED && decision != STATUS_REJECTED && decision != STATUS_ESCALATED) {
            revert InvalidDecision(decision);
        }
        uint8 prev = c.status;
        c.status = decision;
        c.updatedAt = uint64(block.timestamp);
        emit DecisionRecorded(claimId, decision, reasonHash);
        emit StatusChanged(claimId, prev, decision);
    }

    function verifyClaim(bytes32 claimId, bytes32 fingerprint) external view override returns (bool) {
        if (_claims[claimId].status == STATUS_NONE) return false;
        return _claims[claimId].fingerprint == fingerprint;
    }

    function getClaim(bytes32 claimId) external view override returns (Claim memory) {
        if (_claims[claimId].status == STATUS_NONE) revert ClaimNotFound(claimId);
        return _claims[claimId];
    }
}
