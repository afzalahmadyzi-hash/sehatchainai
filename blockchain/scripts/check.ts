import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

interface PackageConfig {
  code: number;
  name: string;
  ratePkr: number;
}

interface HospitalConfig {
  id: string;
  name: string;
  wallet: string;
}

function uuidToBytes32(uuid: string): string {
  return "0x" + uuid.replace(/-/g, "").toLowerCase().padStart(64, "0");
}

function fail(msg: string): never {
  console.error("CHECK FAILED:", msg);
  process.exit(1);
}

async function main() {
  const manifestPath = path.join(__dirname, `../deployments/${network.name}.json`);
  if (!fs.existsSync(manifestPath)) {
    fail(`Deployment manifest missing: ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  console.log(`Checking SehatChainRegistry on ${network.name} at ${manifest.address}...`);

  const code = await ethers.provider.getCode(manifest.address);
  if (!code || code === "0x") {
    fail(`No contract bytecode found at ${manifest.address}`);
  }
  console.log("✔ Contract bytecode verified.");

  const registry = await ethers.getContractAt("SehatChainRegistry", manifest.address);

  const DEFAULT_ADMIN_ROLE = await registry.DEFAULT_ADMIN_ROLE();
  const AGENT_ROLE = await registry.AGENT_ROLE();
  const RELAYER_ROLE = await registry.RELAYER_ROLE();
  const AUDITOR_ROLE = await registry.AUDITOR_ROLE();
  const HOSPITAL_ROLE = await registry.HOSPITAL_ROLE();

  const roleChecks: Array<[string, string, string]> = [
    ["DEFAULT_ADMIN_ROLE", DEFAULT_ADMIN_ROLE, manifest.roles.admin],
    ["AGENT_ROLE", AGENT_ROLE, manifest.roles.agent],
    ["RELAYER_ROLE", RELAYER_ROLE, manifest.roles.relayer],
    ["AUDITOR_ROLE", AUDITOR_ROLE, manifest.roles.auditor],
  ];

  for (const [label, roleHash, addr] of roleChecks) {
    if (!(await registry.hasRole(roleHash, addr))) {
      fail(`${label} missing on ${addr}`);
    }
  }
  console.log("✔ All 4 governance/service roles verified.");

  const packages: PackageConfig[] = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../config/packages.json"), "utf8")
  );
  for (const pkg of packages) {
    const onChainRate = await registry.packageRate(pkg.code);
    if (Number(onChainRate) !== pkg.ratePkr) {
      fail(`Package ${pkg.code} rate mismatch: expected ${pkg.ratePkr}, got ${onChainRate}`);
    }
  }
  console.log(`✔ All ${packages.length} package rates (101-115) verified.`);

  const hospitals: HospitalConfig[] = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../config/hospitals.json"), "utf8")
  );
  for (const h of hospitals) {
    const expectedB32 = uuidToBytes32(h.id);
    const actualB32 = await registry.hospitalIdOf(h.wallet);
    if (actualB32.toLowerCase() !== expectedB32.toLowerCase()) {
      fail(`Hospital ${h.name} (${h.wallet}) id mismatch: expected ${expectedB32}, got ${actualB32}`);
    }
    if (!(await registry.hasRole(HOSPITAL_ROLE, h.wallet))) {
      fail(`HOSPITAL_ROLE missing on ${h.name} (${h.wallet})`);
    }
  }
  console.log(`✔ All ${hospitals.length} demo hospitals verified.`);
  console.log("ALL POST-DEPLOY CHECKS PASSED.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
