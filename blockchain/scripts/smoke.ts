import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

async function main() {
  const manifestPath = path.join(__dirname, `../deployments/${network.name}.json`);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Deployment manifest not found at ${manifestPath}. Run deploy first.`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const registry = await ethers.getContractAt("SehatChainRegistry", manifest.address);

  const signers = await ethers.getSigners();
  // Hardhat deterministic signers matching deploy.ts: 0=admin, 1=auditor & hospital1, 2=agent, 3=relayer
  const auditor = signers[1];
  const hospital1 = signers[1];
  const agent = signers[2];

  const claimId = "0x" + crypto.randomBytes(16).toString("hex").padStart(64, "0");
  const fingerprint = "0x" + crypto.createHash("sha256").update(`smoke-${claimId}`).digest("hex");
  const analysisHash = "0x" + crypto.createHash("sha256").update(`analysis-${claimId}`).digest("hex");
  const reasonHash = "0x" + crypto.createHash("sha256").update(`${claimId}|3|Smoke test approved`).digest("hex");

  console.log("Smoke Claim ID:", claimId);

  const tx1 = await registry.connect(hospital1).registerClaim(claimId, 101, 48000, fingerprint);
  await tx1.wait();
  console.log("1. registerClaim tx:", tx1.hash);

  const tx2 = await registry.connect(agent).recordAnalysis(claimId, 15, analysisHash);
  await tx2.wait();
  console.log("2. recordAnalysis tx:", tx2.hash);

  const tx3 = await registry.connect(auditor).recordDecision(claimId, 3, reasonHash);
  await tx3.wait();
  console.log("3. recordDecision tx:", tx3.hash);

  const verified = await registry.verifyClaim(claimId, fingerprint);
  const claim = await registry.getClaim(claimId);
  console.log("4. verifyClaim result:", verified, "| final status:", Number(claim.status));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
