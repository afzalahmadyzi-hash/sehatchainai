import { expect } from "chai";
import { ethers } from "hardhat";
import { SehatChainRegistry } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("SehatChainRegistry", function () {
  let registry: SehatChainRegistry;
  let admin: HardhatEthersSigner;
  let hospital: HardhatEthersSigner;
  let auditor: HardhatEthersSigner;
  let agent: HardhatEthersSigner;
  let relayer: HardhatEthersSigner;
  let unauthorized: HardhatEthersSigner;

  const HOSPITAL_ID = ethers.keccak256(ethers.toUtf8Bytes("Khyber-Teaching-Hospital"));
  const CLAIM_ID_1 = ethers.keccak256(ethers.toUtf8Bytes("CLAIM-001"));
  const CLAIM_ID_2 = ethers.keccak256(ethers.toUtf8Bytes("CLAIM-002"));
  const FINGERPRINT_1 = ethers.keccak256(ethers.toUtf8Bytes("FINGERPRINT-001"));
  const ANALYSIS_HASH = ethers.keccak256(ethers.toUtf8Bytes("ANALYSIS-JSON-HASH"));
  const REASON_HASH = ethers.keccak256(ethers.toUtf8Bytes("REASON-TEXT-HASH"));

  beforeEach(async function () {
    [admin, hospital, auditor, agent, relayer, unauthorized] = await ethers.getSigners();

    const RegistryFactory = await ethers.getContractFactory("SehatChainRegistry");
    registry = await RegistryFactory.deploy(admin.address);
    await registry.waitForDeployment();

    // Setup roles
    const AUDITOR_ROLE = await registry.AUDITOR_ROLE();
    const AGENT_ROLE = await registry.AGENT_ROLE();
    const RELAYER_ROLE = await registry.RELAYER_ROLE();

    await registry.connect(admin).grantRole(AUDITOR_ROLE, auditor.address);
    await registry.connect(admin).grantRole(AGENT_ROLE, agent.address);
    await registry.connect(admin).grantRole(RELAYER_ROLE, relayer.address);

    // Register Hospital & Rate
    await registry.connect(admin).registerHospital(hospital.address, HOSPITAL_ID);
    await registry.connect(admin).setPackageRate(101, 60000); // Appendectomy cap = 60,000 PKR
  });

  it("should register a hospital and grant HOSPITAL_ROLE", async function () {
    const HOSPITAL_ROLE = await registry.HOSPITAL_ROLE();
    expect(await registry.hasRole(HOSPITAL_ROLE, hospital.address)).to.be.true;
    expect(await registry.hospitalWallets(hospital.address)).to.equal(HOSPITAL_ID);
  });

  it("should enforce package rate cap on claim registration", async function () {
    // 65,000 > 60,000 -> Should revert
    await expect(
      registry.connect(hospital).registerClaim(CLAIM_ID_1, 101, 65000, FINGERPRINT_1)
    ).to.be.revertedWithCustomError(registry, "AmountExceedsPackageRate");

    // 55,000 <= 60,000 -> Should succeed
    await expect(
      registry.connect(hospital).registerClaim(CLAIM_ID_1, 101, 55000, FINGERPRINT_1)
    )
      .to.emit(registry, "ClaimRegistered")
      .withArgs(CLAIM_ID_1, HOSPITAL_ID, 101, 55000, FINGERPRINT_1);

    const claim = await registry.getClaim(CLAIM_ID_1);
    expect(claim.status).to.equal(1); // SUBMITTED
  });

  it("should advance SUBMITTED to UNDER_REVIEW when AI score < 80", async function () {
    await registry.connect(hospital).registerClaim(CLAIM_ID_1, 101, 50000, FINGERPRINT_1);

    // AI agent records score 45 (LOW/MEDIUM risk)
    await expect(
      registry.connect(agent).recordAnalysis(CLAIM_ID_1, 45, ANALYSIS_HASH)
    )
      .to.emit(registry, "AnalysisRecorded")
      .withArgs(CLAIM_ID_1, 45, ANALYSIS_HASH)
      .to.emit(registry, "StatusChanged")
      .withArgs(CLAIM_ID_1, 1, 2); // 1 (SUBMITTED) -> 2 (UNDER_REVIEW)

    const claim = await registry.getClaim(CLAIM_ID_1);
    expect(claim.status).to.equal(2);
    expect(claim.riskScore).to.equal(45);
  });

  it("should escalate SUBMITTED to ESCALATED when AI score >= 80", async function () {
    await registry.connect(hospital).registerClaim(CLAIM_ID_1, 101, 50000, FINGERPRINT_1);

    // AI agent records score 85 (CRITICAL risk)
    await expect(
      registry.connect(agent).recordAnalysis(CLAIM_ID_1, 85, ANALYSIS_HASH)
    )
      .to.emit(registry, "StatusChanged")
      .withArgs(CLAIM_ID_1, 1, 5); // 1 -> 5 (ESCALATED)

    const claim = await registry.getClaim(CLAIM_ID_1);
    expect(claim.status).to.equal(5);
  });

  it("should escalate on patient dispute (confirmed = false)", async function () {
    await registry.connect(hospital).registerClaim(CLAIM_ID_1, 101, 50000, FINGERPRINT_1);
    await registry.connect(agent).recordAnalysis(CLAIM_ID_1, 25, ANALYSIS_HASH); // Status = 2 (UNDER_REVIEW)

    // Patient disputes: false
    await expect(registry.connect(relayer).recordPatientResponse(CLAIM_ID_1, false))
      .to.emit(registry, "PatientResponded")
      .withArgs(CLAIM_ID_1, false)
      .to.emit(registry, "StatusChanged")
      .withArgs(CLAIM_ID_1, 2, 5); // 2 -> 5 (ESCALATED)

    const claim = await registry.getClaim(CLAIM_ID_1);
    expect(claim.status).to.equal(5);
  });

  it("should only allow AUDITOR to APPROVE or REJECT claims", async function () {
    await registry.connect(hospital).registerClaim(CLAIM_ID_1, 101, 50000, FINGERPRINT_1);
    await registry.connect(agent).recordAnalysis(CLAIM_ID_1, 30, ANALYSIS_HASH); // UNDER_REVIEW

    // Agent attempts to APPROVE -> Reverts due to missing AUDITOR_ROLE
    await expect(
      registry.connect(agent).recordDecision(CLAIM_ID_1, 3, REASON_HASH)
    ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");

    // Auditor approves -> Status becomes 3 (APPROVED)
    await expect(
      registry.connect(auditor).recordDecision(CLAIM_ID_1, 3, REASON_HASH)
    )
      .to.emit(registry, "DecisionRecorded")
      .withArgs(CLAIM_ID_1, 3, REASON_HASH)
      .to.emit(registry, "StatusChanged")
      .withArgs(CLAIM_ID_1, 2, 3);

    const claim = await registry.getClaim(CLAIM_ID_1);
    expect(claim.status).to.equal(3);
  });

  it("should verify fingerprint integrity", async function () {
    await registry.connect(hospital).registerClaim(CLAIM_ID_1, 101, 50000, FINGERPRINT_1);

    expect(await registry.verifyClaim(CLAIM_ID_1, FINGERPRINT_1)).to.be.true;

    const tamperedFingerprint = ethers.keccak256(ethers.toUtf8Bytes("TAMPERED-DATA"));
    expect(await registry.verifyClaim(CLAIM_ID_1, tamperedFingerprint)).to.be.false;
  });
});
