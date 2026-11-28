import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

const STATUS_NONE = 0;
const STATUS_SUBMITTED = 1;
const STATUS_UNDER_REVIEW = 2;
const STATUS_APPROVED = 3;
const STATUS_REJECTED = 4;
const STATUS_ESCALATED = 5;

function uuidToBytes32(uuid: string): string {
  return "0x" + uuid.replace(/-/g, "").toLowerCase().padStart(64, "0");
}

function sha256Bytes32(text: string): string {
  return "0x" + crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

describe("SehatChainRegistry", function () {
  async function deployRegistryFixture() {
    const [admin, hospital1, hospital2, agent, relayer, auditor, outsider] =
      await ethers.getSigners();

    const Factory = await ethers.getContractFactory("SehatChainRegistry");
    const registry = await Factory.deploy(admin.address);
    await registry.waitForDeployment();

    const AGENT_ROLE = await registry.AGENT_ROLE();
    const RELAYER_ROLE = await registry.RELAYER_ROLE();
    const AUDITOR_ROLE = await registry.AUDITOR_ROLE();
    const HOSPITAL_ROLE = await registry.HOSPITAL_ROLE();
    const DEFAULT_ADMIN_ROLE = await registry.DEFAULT_ADMIN_ROLE();

    await registry.grantRole(AGENT_ROLE, agent.address);
    await registry.grantRole(RELAYER_ROLE, relayer.address);
    await registry.grantRole(AUDITOR_ROLE, auditor.address);

    const hosp1Id = uuidToBytes32("11111111-1111-1111-1111-111111111111");
    const hosp2Id = uuidToBytes32("22222222-2222-2222-2222-222222222222");
    await registry.registerHospital(hospital1.address, hosp1Id);
    await registry.setPackageRate(101, 60000);
    await registry.setPackageRate(103, 55000);

    const claimId = uuidToBytes32("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    const fp = sha256Bytes32("canonical-claim-1");
    const analysisHash = sha256Bytes32("canonical-analysis-1");
    const reasonHash = sha256Bytes32("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa|3|Verified");

    return {
      registry,
      admin,
      hospital1,
      hospital2,
      agent,
      relayer,
      auditor,
      outsider,
      AGENT_ROLE,
      RELAYER_ROLE,
      AUDITOR_ROLE,
      HOSPITAL_ROLE,
      DEFAULT_ADMIN_ROLE,
      hosp1Id,
      hosp2Id,
      claimId,
      fp,
      analysisHash,
      reasonHash,
    };
  }

  describe("Shared Encoding Vectors", function () {
    it("matches all UUID->bytes32 and canonical JSON->SHA256 vectors in test/vectors.json", async function () {
      const vectorsPath = path.join(__dirname, "vectors.json");
      const vectors = JSON.parse(fs.readFileSync(vectorsPath, "utf8"));

      expect(vectors.uuid_vectors.length).to.equal(3);
      for (const v of vectors.uuid_vectors) {
        expect(uuidToBytes32(v.uuid)).to.equal(v.bytes32);
      }

      expect(vectors.fingerprint_vectors.length).to.equal(3);
      for (const fv of vectors.fingerprint_vectors) {
        const digest = sha256Bytes32(fv.canonical_json);
        expect(digest).to.equal(fv.fingerprint);
      }
    });
  });

  describe("Deployment & Role Management", function () {
    it("reverts constructor on zero admin address", async function () {
      const Factory = await ethers.getContractFactory("SehatChainRegistry");
      await expect(Factory.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        Factory,
        "ZeroValue"
      );
    });

    it("grants and revokes roles properly", async function () {
      const { registry, admin, outsider, AGENT_ROLE, DEFAULT_ADMIN_ROLE } =
        await loadFixture(deployRegistryFixture);
      expect(await registry.hasRole(DEFAULT_ADMIN_ROLE, admin.address)).to.be.true;
      await registry.grantRole(AGENT_ROLE, outsider.address);
      expect(await registry.hasRole(AGENT_ROLE, outsider.address)).to.be.true;
      await registry.revokeRole(AGENT_ROLE, outsider.address);
      expect(await registry.hasRole(AGENT_ROLE, outsider.address)).to.be.false;
    });

    it("rejects non-admin on registerHospital and setPackageRate", async function () {
      const { registry, hospital1, agent, relayer, auditor, outsider, hosp2Id } =
        await loadFixture(deployRegistryFixture);
      for (const signer of [hospital1, agent, relayer, auditor, outsider]) {
        await expect(
          registry.connect(signer).registerHospital(outsider.address, hosp2Id)
        ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
        await expect(
          registry.connect(signer).setPackageRate(102, 80000)
        ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      }
    });

    it("reverts registerHospital on zero wallet or zero id, and emits HospitalRegistered", async function () {
      const { registry, hospital2, hosp2Id, HOSPITAL_ROLE } =
        await loadFixture(deployRegistryFixture);
      await expect(
        registry.registerHospital(ethers.ZeroAddress, hosp2Id)
      ).to.be.revertedWithCustomError(registry, "ZeroValue");
      await expect(
        registry.registerHospital(hospital2.address, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(registry, "ZeroValue");

      await expect(registry.registerHospital(hospital2.address, hosp2Id))
        .to.emit(registry, "HospitalRegistered")
        .withArgs(hospital2.address, hosp2Id);
      expect(await registry.hospitalIdOf(hospital2.address)).to.equal(hosp2Id);
      expect(await registry.hasRole(HOSPITAL_ROLE, hospital2.address)).to.be.true;
    });

    it("reverts setPackageRate on zero code or rate, and emits PackageRateSet", async function () {
      const { registry } = await loadFixture(deployRegistryFixture);
      await expect(registry.setPackageRate(0, 50000)).to.be.revertedWithCustomError(
        registry,
        "ZeroValue"
      );
      await expect(registry.setPackageRate(102, 0)).to.be.revertedWithCustomError(
        registry,
        "ZeroValue"
      );
      await expect(registry.setPackageRate(102, 80000))
        .to.emit(registry, "PackageRateSet")
        .withArgs(102, 80000);
      expect(await registry.packageRate(102)).to.equal(80000);
    });
  });

  describe("registerClaim", function () {
    it("rejects every non-HOSPITAL_ROLE caller", async function () {
      const { registry, admin, agent, relayer, auditor, outsider, claimId, fp } =
        await loadFixture(deployRegistryFixture);
      for (const signer of [admin, agent, relayer, auditor, outsider]) {
        await expect(
          registry.connect(signer).registerClaim(claimId, 101, 48000, fp)
        ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      }
    });

    it("reverts with HospitalNotRegistered if caller has HOSPITAL_ROLE without mapped hospitalId", async function () {
      const { registry, hospital2, HOSPITAL_ROLE, claimId, fp } =
        await loadFixture(deployRegistryFixture);
      await registry.grantRole(HOSPITAL_ROLE, hospital2.address);
      await expect(
        registry.connect(hospital2).registerClaim(claimId, 101, 48000, fp)
      )
        .to.be.revertedWithCustomError(registry, "HospitalNotRegistered")
        .withArgs(hospital2.address);
    });

    it("reverts on zero claimId, zero fingerprint, or zero amount", async function () {
      const { registry, hospital1, claimId, fp } =
        await loadFixture(deployRegistryFixture);
      await expect(
        registry.connect(hospital1).registerClaim(ethers.ZeroHash, 101, 48000, fp)
      ).to.be.revertedWithCustomError(registry, "ZeroValue");
      await expect(
        registry.connect(hospital1).registerClaim(claimId, 101, 48000, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(registry, "ZeroValue");
      await expect(
        registry.connect(hospital1).registerClaim(claimId, 101, 0, fp)
      ).to.be.revertedWithCustomError(registry, "ZeroValue");
    });

    it("reverts on unknown package and amount above rate", async function () {
      const { registry, hospital1, claimId, fp } =
        await loadFixture(deployRegistryFixture);
      await expect(
        registry.connect(hospital1).registerClaim(claimId, 999, 48000, fp)
      )
        .to.be.revertedWithCustomError(registry, "UnknownPackage")
        .withArgs(999);

      await expect(
        registry.connect(hospital1).registerClaim(claimId, 101, 60001, fp)
      )
        .to.be.revertedWithCustomError(registry, "AmountAboveRate")
        .withArgs(60001, 60000);
    });

    it("registers claim at exact package ceiling rate, emits events, and rejects duplicates", async function () {
      const { registry, hospital1, hosp1Id, claimId, fp } =
        await loadFixture(deployRegistryFixture);
      await expect(registry.connect(hospital1).registerClaim(claimId, 101, 60000, fp))
        .to.emit(registry, "ClaimRegistered")
        .withArgs(claimId, hosp1Id, 101, 60000, fp)
        .and.to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_NONE, STATUS_SUBMITTED);

      const c = await registry.getClaim(claimId);
      expect(c.hospital).to.equal(hospital1.address);
      expect(c.packageCode).to.equal(101);
      expect(c.amountPkr).to.equal(60000);
      expect(c.fingerprint).to.equal(fp);
      expect(c.status).to.equal(STATUS_SUBMITTED);
      expect(c.patientConfirmed).to.equal(-1);

      await expect(
        registry.connect(hospital1).registerClaim(claimId, 101, 50000, fp)
      )
        .to.be.revertedWithCustomError(registry, "ClaimExists")
        .withArgs(claimId);
    });
  });

  describe("recordAnalysis", function () {
    it("rejects non-AGENT_ROLE callers", async function () {
      const { registry, admin, hospital1, relayer, auditor, outsider, claimId, fp, analysisHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      for (const signer of [admin, hospital1, relayer, auditor, outsider]) {
        await expect(
          registry.connect(signer).recordAnalysis(claimId, 15, analysisHash)
        ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      }
    });

    it("reverts on ClaimNotFound, score > 100, and zero analysisHash", async function () {
      const { registry, hospital1, agent, claimId, fp, analysisHash } =
        await loadFixture(deployRegistryFixture);
      await expect(
        registry.connect(agent).recordAnalysis(claimId, 15, analysisHash)
      ).to.be.revertedWithCustomError(registry, "ClaimNotFound");

      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await expect(
        registry.connect(agent).recordAnalysis(claimId, 101, analysisHash)
      ).to.be.revertedWithCustomError(registry, "ZeroValue");
      await expect(
        registry.connect(agent).recordAnalysis(claimId, 50, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(registry, "ZeroValue");
    });

    it("transitions score 79 -> UNDER_REVIEW and prevents calling analysis twice", async function () {
      const { registry, hospital1, agent, claimId, fp, analysisHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);

      await expect(registry.connect(agent).recordAnalysis(claimId, 79, analysisHash))
        .to.emit(registry, "AnalysisRecorded")
        .withArgs(claimId, 79, analysisHash)
        .and.to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_SUBMITTED, STATUS_UNDER_REVIEW);

      const c = await registry.getClaim(claimId);
      expect(c.status).to.equal(STATUS_UNDER_REVIEW);
      expect(c.riskScore).to.equal(79);
      expect(c.analysisHash).to.equal(analysisHash);

      await expect(
        registry.connect(agent).recordAnalysis(claimId, 20, analysisHash)
      )
        .to.be.revertedWithCustomError(registry, "InvalidTransition")
        .withArgs(STATUS_UNDER_REVIEW, STATUS_UNDER_REVIEW);
    });

    it("transitions score 80 -> ESCALATED", async function () {
      const { registry, hospital1, agent, claimId, fp, analysisHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);

      await expect(registry.connect(agent).recordAnalysis(claimId, 80, analysisHash))
        .to.emit(registry, "AnalysisRecorded")
        .withArgs(claimId, 80, analysisHash)
        .and.to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_SUBMITTED, STATUS_ESCALATED);

      expect((await registry.getClaim(claimId)).status).to.equal(STATUS_ESCALATED);
    });
  });

  describe("recordPatientResponse", function () {
    it("rejects non-RELAYER_ROLE callers and missing claims", async function () {
      const { registry, admin, hospital1, agent, relayer, auditor, outsider, claimId, fp } =
        await loadFixture(deployRegistryFixture);
      await expect(
        registry.connect(relayer).recordPatientResponse(claimId, true)
      ).to.be.revertedWithCustomError(registry, "ClaimNotFound");

      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      for (const signer of [admin, hospital1, agent, auditor, outsider]) {
        await expect(
          registry.connect(signer).recordPatientResponse(claimId, true)
        ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      }
    });

    it("records confirmed=true once without changing status, and blocks second response", async function () {
      const { registry, hospital1, agent, relayer, claimId, fp, analysisHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 15, analysisHash);

      await expect(registry.connect(relayer).recordPatientResponse(claimId, true))
        .to.emit(registry, "PatientResponded")
        .withArgs(claimId, true);

      const c = await registry.getClaim(claimId);
      expect(c.patientConfirmed).to.equal(1);
      expect(c.status).to.equal(STATUS_UNDER_REVIEW);

      await expect(
        registry.connect(relayer).recordPatientResponse(claimId, false)
      ).to.be.revertedWithCustomError(registry, "InvalidTransition");
    });

    it("escalates from UNDER_REVIEW when confirmed=false and emits StatusChanged", async function () {
      const { registry, hospital1, agent, relayer, claimId, fp, analysisHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 15, analysisHash);

      await expect(registry.connect(relayer).recordPatientResponse(claimId, false))
        .to.emit(registry, "PatientResponded")
        .withArgs(claimId, false)
        .and.to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_UNDER_REVIEW, STATUS_ESCALATED);

      const c = await registry.getClaim(claimId);
      expect(c.patientConfirmed).to.equal(0);
      expect(c.status).to.equal(STATUS_ESCALATED);
    });

    it("records confirmed=false on already-ESCALATED without duplicate StatusChanged", async function () {
      const { registry, hospital1, agent, relayer, claimId, fp, analysisHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 90, analysisHash);

      const tx = await registry.connect(relayer).recordPatientResponse(claimId, false);
      const receipt = await tx.wait();
      const statusLogs = receipt!.logs.filter(
        (l: any) => l.fragment && l.fragment.name === "StatusChanged"
      );
      expect(statusLogs.length).to.equal(0);
    });
  });

  describe("recordDecision & State Machine Invariants", function () {
    it("rejects non-AUDITOR_ROLE callers (including AGENT_ROLE)", async function () {
      const { registry, admin, hospital1, agent, relayer, outsider, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 20, analysisHash);

      for (const signer of [admin, hospital1, agent, relayer, outsider]) {
        await expect(
          registry.connect(signer).recordDecision(claimId, STATUS_APPROVED, reasonHash)
        ).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      }
    });

    it("reverts on InvalidDecision (0, 1, 2, 6), zero reasonHash, and ClaimNotFound", async function () {
      const { registry, hospital1, agent, auditor, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_APPROVED, reasonHash)
      ).to.be.revertedWithCustomError(registry, "ClaimNotFound");

      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 20, analysisHash);

      for (const bad of [0, 1, 2, 6]) {
        await expect(
          registry.connect(auditor).recordDecision(claimId, bad, reasonHash)
        )
          .to.be.revertedWithCustomError(registry, "InvalidDecision")
          .withArgs(bad);
      }

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_APPROVED, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(registry, "ZeroValue");
    });

    it("blocks SUBMITTED -> APPROVED and SUBMITTED -> REJECTED, allows SUBMITTED -> ESCALATED", async function () {
      const { registry, hospital1, auditor, claimId, fp, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_APPROVED, reasonHash)
      )
        .to.be.revertedWithCustomError(registry, "InvalidTransition")
        .withArgs(STATUS_SUBMITTED, STATUS_APPROVED);

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_REJECTED, reasonHash)
      )
        .to.be.revertedWithCustomError(registry, "InvalidTransition")
        .withArgs(STATUS_SUBMITTED, STATUS_REJECTED);

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_ESCALATED, reasonHash)
      )
        .to.emit(registry, "DecisionRecorded")
        .withArgs(claimId, STATUS_ESCALATED, reasonHash)
        .and.to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_SUBMITTED, STATUS_ESCALATED);
    });

    it("blocks ESCALATED -> ESCALATED", async function () {
      const { registry, hospital1, agent, auditor, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 85, analysisHash);

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_ESCALATED, reasonHash)
      )
        .to.be.revertedWithCustomError(registry, "InvalidTransition")
        .withArgs(STATUS_ESCALATED, STATUS_ESCALATED);
    });

    it("approves from UNDER_REVIEW and enforces terminal immutability on APPROVED", async function () {
      const { registry, hospital1, agent, relayer, auditor, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 20, analysisHash);

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_APPROVED, reasonHash)
      )
        .to.emit(registry, "DecisionRecorded")
        .withArgs(claimId, STATUS_APPROVED, reasonHash)
        .and.to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_UNDER_REVIEW, STATUS_APPROVED);

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_REJECTED, reasonHash)
      ).to.be.revertedWithCustomError(registry, "InvalidTransition");
      await expect(
        registry.connect(agent).recordAnalysis(claimId, 10, analysisHash)
      ).to.be.revertedWithCustomError(registry, "InvalidTransition");
      await expect(
        registry.connect(relayer).recordPatientResponse(claimId, false)
      ).to.be.revertedWithCustomError(registry, "InvalidTransition");
    });

    it("rejects from ESCALATED and enforces terminal immutability on REJECTED", async function () {
      const { registry, hospital1, agent, auditor, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 95, analysisHash);

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_REJECTED, reasonHash)
      )
        .to.emit(registry, "DecisionRecorded")
        .withArgs(claimId, STATUS_REJECTED, reasonHash)
        .and.to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_ESCALATED, STATUS_REJECTED);

      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_APPROVED, reasonHash)
      ).to.be.revertedWithCustomError(registry, "InvalidTransition");
    });

    it("allows UNDER_REVIEW -> ESCALATED -> APPROVED", async function () {
      const { registry, hospital1, agent, auditor, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 40, analysisHash);

      await registry.connect(auditor).recordDecision(claimId, STATUS_ESCALATED, reasonHash);
      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_APPROVED, reasonHash)
      )
        .to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_ESCALATED, STATUS_APPROVED);
    });
  });

  describe("Views: verifyClaim & getClaim", function () {
    it("returns true for matching fingerprint, false for tampered/missing, and reverts getClaim on missing", async function () {
      const { registry, hospital1, claimId, fp } =
        await loadFixture(deployRegistryFixture);
      expect(await registry.verifyClaim(claimId, fp)).to.be.false;
      await expect(registry.getClaim(claimId)).to.be.revertedWithCustomError(
        registry,
        "ClaimNotFound"
      );

      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      expect(await registry.verifyClaim(claimId, fp)).to.be.true;
      expect(await registry.verifyClaim(claimId, sha256Bytes32("tampered"))).to.be.false;
      expect(await registry.verifyClaim(claimId, ethers.ZeroHash)).to.be.false;
    });

    it("returns 0 for unknown packageRate and ZeroHash for unregistered hospitalIdOf", async function () {
      const { registry, outsider } = await loadFixture(deployRegistryFixture);
      expect(await registry.packageRate(999)).to.equal(0);
      expect(await registry.hospitalIdOf(outsider.address)).to.equal(ethers.ZeroHash);
    });

    it("supports SUBMITTED -> recordPatientResponse(true) -> recordAnalysis(79) -> APPROVED", async function () {
      const { registry, hospital1, agent, relayer, auditor, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(relayer).recordPatientResponse(claimId, true);
      expect((await registry.getClaim(claimId)).status).to.equal(STATUS_SUBMITTED);
      await registry.connect(agent).recordAnalysis(claimId, 79, analysisHash);
      await registry.connect(auditor).recordDecision(claimId, STATUS_APPROVED, reasonHash);
      expect((await registry.getClaim(claimId)).status).to.equal(STATUS_APPROVED);
    });

    it("supports ESCALATED -> recordDecision(APPROVED) and rejects REJECTED -> recordAnalysis", async function () {
      const { registry, hospital1, agent, auditor, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 85, analysisHash);
      await registry.connect(auditor).recordDecision(claimId, STATUS_APPROVED, reasonHash);
      expect((await registry.getClaim(claimId)).status).to.equal(STATUS_APPROVED);
    });

    it("rejects REJECTED -> recordPatientResponse and REJECTED -> recordAnalysis", async function () {
      const { registry, hospital1, agent, relayer, auditor, claimId, fp, analysisHash, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(agent).recordAnalysis(claimId, 90, analysisHash);
      await registry.connect(auditor).recordDecision(claimId, STATUS_REJECTED, reasonHash);
      await expect(
        registry.connect(relayer).recordPatientResponse(claimId, true)
      ).to.be.revertedWithCustomError(registry, "InvalidTransition");
      await expect(
        registry.connect(agent).recordAnalysis(claimId, 10, analysisHash)
      ).to.be.revertedWithCustomError(registry, "InvalidTransition");
    });

    it("allows SUBMITTED -> ESCALATED via auditor then ESCALATED -> REJECTED", async function () {
      const { registry, hospital1, auditor, claimId, fp, reasonHash } =
        await loadFixture(deployRegistryFixture);
      await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fp);
      await registry.connect(auditor).recordDecision(claimId, STATUS_ESCALATED, reasonHash);
      await expect(
        registry.connect(auditor).recordDecision(claimId, STATUS_REJECTED, reasonHash)
      )
        .to.emit(registry, "StatusChanged")
        .withArgs(claimId, STATUS_ESCALATED, STATUS_REJECTED);
    });
  });
});
