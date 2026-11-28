import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

interface HospitalConfig {
  id: string;
  name: string;
  wallet: string;
}

interface PackageConfig {
  code: number;
  name: string;
  icd: string;
  ratePkr: number;
}

function uuidToBytes32(uuid: string): string {
  return "0x" + uuid.replace(/-/g, "").toLowerCase().padStart(64, "0");
}

async function main() {
  const signers = await ethers.getSigners();
  const deployer = signers[0];
  const chainId = Number((await ethers.provider.getNetwork()).chainId);

  console.log(`Deploying SehatChainRegistry on ${network.name} (chainId=${chainId})...`);
  console.log("Deployer/Admin:", deployer.address);

  const RegistryFactory = await ethers.getContractFactory("SehatChainRegistry");
  const registry = await RegistryFactory.deploy(deployer.address);
  const deployTx = registry.deploymentTransaction();
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  const receipt = deployTx ? await deployTx.wait() : null;
  const deployBlock = receipt ? receipt.blockNumber : await ethers.provider.getBlockNumber();
  const txHash = deployTx ? deployTx.hash : ethers.ZeroHash;

  console.log("Deployed at:", address, "block:", deployBlock);

  // Resolve role addresses from env or Hardhat deterministic signers
  const auditorAddr =
    process.env.AUDITOR_ADDRESS || (signers[1] ? signers[1].address : deployer.address);
  const agentAddr =
    process.env.AGENT_ADDRESS || (signers[2] ? signers[2].address : deployer.address);
  const relayerAddr =
    process.env.RELAYER_ADDRESS || (signers[3] ? signers[3].address : deployer.address);

  const AGENT_ROLE = await registry.AGENT_ROLE();
  const RELAYER_ROLE = await registry.RELAYER_ROLE();
  const AUDITOR_ROLE = await registry.AUDITOR_ROLE();

  await (await registry.grantRole(AGENT_ROLE, agentAddr)).wait();
  await (await registry.grantRole(RELAYER_ROLE, relayerAddr)).wait();
  await (await registry.grantRole(AUDITOR_ROLE, auditorAddr)).wait();
  console.log("Granted AGENT, RELAYER, AUDITOR roles.");

  // Register 4 demo hospitals from config/hospitals.json
  const hospitalsPath = path.join(__dirname, "../config/hospitals.json");
  const hospitals: HospitalConfig[] = JSON.parse(fs.readFileSync(hospitalsPath, "utf8"));
  const registeredHospitals: Array<{ id: string; bytes32Id: string; name: string; wallet: string }> =
    [];

  for (const h of hospitals) {
    const b32 = uuidToBytes32(h.id);
    await (await registry.registerHospital(h.wallet, b32)).wait();
    registeredHospitals.push({ id: h.id, bytes32Id: b32, name: h.name, wallet: h.wallet });
  }
  console.log(`Registered ${registeredHospitals.length} demo hospitals.`);

  // Set package ceiling rates 101-115 from config/packages.json
  const packagesPath = path.join(__dirname, "../config/packages.json");
  const packages: PackageConfig[] = JSON.parse(fs.readFileSync(packagesPath, "utf8"));
  for (const pkg of packages) {
    await (await registry.setPackageRate(pkg.code, pkg.ratePkr)).wait();
  }
  console.log(`Configured ${packages.length} package rates (101-115).`);

  // Write deployments/<network>.json
  const deploymentsDir = path.join(__dirname, "../deployments");
  fs.mkdirSync(deploymentsDir, { recursive: true });
  const manifest = {
    address,
    chainId,
    deployBlock,
    txHash,
    roles: {
      admin: deployer.address,
      auditor: auditorAddr,
      agent: agentAddr,
      relayer: relayerAddr,
    },
    hospitals: registeredHospitals,
  };
  const outFile = path.join(deploymentsDir, `${network.name}.json`);
  fs.writeFileSync(outFile, JSON.stringify(manifest, null, 2));
  console.log("Saved deployment manifest:", outFile);

  // Export ABI to abi/SehatChainRegistry.json
  const artifactPath = path.join(
    __dirname,
    "../artifacts/contracts/SehatChainRegistry.sol/SehatChainRegistry.json"
  );
  const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  const abiDir = path.join(__dirname, "../abi");
  fs.mkdirSync(abiDir, { recursive: true });
  fs.writeFileSync(path.join(abiDir, "SehatChainRegistry.json"), JSON.stringify(artifact.abi, null, 2));
  console.log("Exported ABI to abi/SehatChainRegistry.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
