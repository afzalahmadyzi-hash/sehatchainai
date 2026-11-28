import { expect } from "chai";
import { ethers } from "hardhat";
import { SampleRegistry } from "../typechain-types";
import { SignerWithAddress } from "@nomicfoundation/hardhat-ethers/signers";

describe("Phase 0 — Hardhat Dev Environment & Sample Contract Verification", function () {
  let sampleRegistry: SampleRegistry;
  let admin: SignerWithAddress;
  let hospital: SignerWithAddress;

  const mockHospitalId = ethers.encodeBytes32String("HOSP-KTH-001");
  const mockClaimId = ethers.encodeBytes32String("SC-2026-000001");
  const mockFingerprint = ethers.keccak256(ethers.toUtf8Bytes("canonical-json-fingerprint"));
  const alteredFingerprint = ethers.keccak256(ethers.toUtf8Bytes("tampered-fingerprint"));
  const packageCode = 101; // Appendectomy
  const packageRate = 85000n; // PKR 85,000

  beforeEach(async function () {
    [admin, hospital] = await ethers.getSigners();

    const SampleRegistryFactory = await ethers.getContractFactory("SampleRegistry");
    sampleRegistry = await SampleRegistryFactory.deploy();
    await sampleRegistry.waitForDeployment();
  });

  it("should deploy SampleRegistry and allow admin to configure rates and hospitals", async function () {
    // Admin registers hospital
    await expect(sampleRegistry.connect(admin).registerHospital(hospital.address, mockHospitalId))
      .to.emit(sampleRegistry, "HospitalRegistered")
      .withArgs(hospital.address, mockHospitalId);

    expect(await sampleRegistry.hospitalIdOf(hospital.address)).to.equal(mockHospitalId);

    // Admin sets package ceiling rate
    await expect(sampleRegistry.connect(admin).setPackageRate(packageCode, packageRate))
      .to.emit(sampleRegistry, "PackageRateSet")
      .withArgs(packageCode, packageRate);

    expect(await sampleRegistry.packageRate(packageCode)).to.equal(packageRate);
  });

  it("should register a claim and verify cryptographic integrity against tampering", async function () {
    // Setup hospital and rate
    await sampleRegistry.connect(admin).registerHospital(hospital.address, mockHospitalId);
    await sampleRegistry.connect(admin).setPackageRate(packageCode, packageRate);

    const claimAmount = 75000n; // Within ceiling

    // Register claim from hospital wallet
    await expect(
      sampleRegistry.connect(hospital).registerClaim(
        mockClaimId,
        packageCode,
        claimAmount,
        mockFingerprint
      )
    )
      .to.emit(sampleRegistry, "ClaimRegistered")
      .withArgs(mockClaimId, mockHospitalId, packageCode, claimAmount, mockFingerprint)
      .and.to.emit(sampleRegistry, "StatusChanged")
      .withArgs(mockClaimId, 0, 1);

    // Verify claim with matching fingerprint
    const isValid = await sampleRegistry.verifyClaim(mockClaimId, mockFingerprint);
    expect(isValid).to.be.true;

    // Verify claim with tampered fingerprint -> MUST return false
    const isTamperedValid = await sampleRegistry.verifyClaim(mockClaimId, alteredFingerprint);
    expect(isTamperedValid).to.be.false;

    // Inspect on-chain record
    const record = await sampleRegistry.getClaim(mockClaimId);
    expect(record.hospital).to.equal(hospital.address);
    expect(record.packageCode).to.equal(packageCode);
    expect(record.amountPkr).to.equal(claimAmount);
    expect(record.fingerprint).to.equal(mockFingerprint);
    expect(record.status).to.equal(1); // STATUS_SUBMITTED
    expect(record.patientConfirmed).to.equal(-1); // Unanswered
  });

  it("should revert if claim amount exceeds package ceiling rate", async function () {
    await sampleRegistry.connect(admin).registerHospital(hospital.address, mockHospitalId);
    await sampleRegistry.connect(admin).setPackageRate(packageCode, packageRate);

    const excessiveAmount = 90000n; // Exceeds PKR 85,000

    await expect(
      sampleRegistry.connect(hospital).registerClaim(
        mockClaimId,
        packageCode,
        excessiveAmount,
        mockFingerprint
      )
    ).to.be.revertedWithCustomError(sampleRegistry, "AmountAboveRate")
      .withArgs(excessiveAmount, packageRate);
  });
});
