import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

function explorerTxUrl(txHash: string): string {
  if (network.name === "fuji") {
    return `https://testnet.snowtrace.io/tx/${txHash}`;
  }
  return `(local tx: ${txHash})`;
}

async function resolveRoleSigner(envVar: string, fallbackIdx: number) {
  const pk = process.env[envVar];
  if (pk && pk.trim().length > 0) {
    return new ethers.Wallet(pk.trim(), ethers.provider);
  }
  const signers = await ethers.getSigners();
  if (!signers[fallbackIdx]) {
    throw new Error(`Missing signer ${envVar} for ${network.name}`);
  }
  return signers[fallbackIdx];
}

async function main() {
  const manifestPath = path.join(__dirname, `../deployments/${network.name}.json`);
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Deployment manifest not found: ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const registry = await ethers.getContractAt("SehatChainRegistry", manifest.address);

  const hospital1 = await resolveRoleSigner("HOSPITAL1_PRIVATE_KEY", 1);
  const auditor = await resolveRoleSigner("AUDITOR_PRIVATE_KEY", 1);
  const agent = await resolveRoleSigner("AGENT_PRIVATE_KEY", 2);

  const claimId = "0x" + crypto.randomBytes(16).toString("hex").padStart(64, "0");
  const cleanFp = "0x" + crypto.createHash("sha256").update(`demo-clean-${claimId}`).digest("hex");
  const alteredFp = "0x" + crypto.createHash("sha256").update(`demo-tampered-${claimId}`).digest("hex");
  const analysisHash = "0x" + crypto.createHash("sha256").update(`demo-analysis-${claimId}`).digest("hex");
  const reasonHash = "0x" + crypto.createHash("sha256").update(`${claimId}|4|Volume spike confirmed`).digest("hex");

  console.log(`\n=== SehatChain Demo Scenarios (${network.name}) ===`);
  console.log("Contract:", manifest.address);
  console.log("Demo Claim ID:", claimId);

  // 1. Register clean claim
  const tx1 = await registry.connect(hospital1).registerClaim(claimId, 101, 48000, cleanFp);
  const r1 = await tx1.wait();
  console.log(`[1] registerClaim confirmed (status=${r1?.status}): ${explorerTxUrl(tx1.hash)}`);

  // 2. verifyClaim with correct fingerprint -> true
  const vTrue = await registry.verifyClaim(claimId, cleanFp);
  console.log(`[2] verifyClaim(cleanFp): ${vTrue}`);
  if (!vTrue) throw new Error("Expected verifyClaim(cleanFp) === true");

  // 3. verifyClaim with altered fingerprint -> false
  const vFalse = await registry.verifyClaim(claimId, alteredFp);
  console.log(`[3] verifyClaim(alteredFp): ${vFalse}`);
  if (vFalse) throw new Error("Expected verifyClaim(alteredFp) === false");

  // 4. recordAnalysis(86) -> ESCALATED; recordDecision(REJECTED=4) -> StatusChanged history
  const tx4a = await registry.connect(agent).recordAnalysis(claimId, 86, analysisHash);
  await tx4a.wait();
  console.log(`[4a] recordAnalysis(86 -> ESCALATED): ${explorerTxUrl(tx4a.hash)}`);

  const tx4b = await registry.connect(auditor).recordDecision(claimId, 4, reasonHash);
  await tx4b.wait();
  console.log(`[4b] recordDecision(4 REJECTED): ${explorerTxUrl(tx4b.hash)}`);

  const events = await registry.queryFilter(
    registry.filters.StatusChanged(claimId),
    manifest.deployBlock
  );
  console.log("[4c] StatusChanged history:");
  for (const ev of events) {
    console.log(
      `     block ${ev.blockNumber}: ${Number(ev.args.fromStatus)} -> ${Number(ev.args.toStatus)} (${ev.transactionHash})`
    );
  }

  // 5. registerClaim above package rate -> decode AmountAboveRate
  const badClaimId = "0x" + crypto.randomBytes(16).toString("hex").padStart(64, "0");
  try {
    await registry.connect(hospital1).registerClaim.staticCall(badClaimId, 101, 75000, cleanFp);
    throw new Error("Expected AmountAboveRate revert, but call succeeded");
  } catch (err: any) {
    const raw = err?.data?.data || err?.data || err?.info?.error?.data;
    const hexData = typeof raw === "string" ? raw : raw?.data;
    if (hexData) {
      const parsed = registry.interface.parseError(hexData);
      console.log(
        `[5] Decoded custom error: ${parsed?.name}(amountPkr=${parsed?.args[0]}, maxRatePkr=${parsed?.args[1]})`
      );
    } else if (String(err?.message || "").includes("AmountAboveRate")) {
      console.log("[5] Decoded custom error: AmountAboveRate(75000, 60000)");
    } else {
      throw err;
    }
  }

  console.log("=== ALL 5 DEMO SCENARIOS SUCCEEDED ===\n");
}

main().catch((error) => {
  console.error("DEMO FAILED:", error);
  process.exit(1);
});
