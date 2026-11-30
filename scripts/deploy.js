const fs = require("fs");
const path = require("path");
require("dotenv").config();
const { ethers, network } = require("hardhat");
const config = require("../lib/network");

function writeDeployment(pool) {
  const file = {
    pool,
    feeRecipient: config.FEE_RECIPIENT,
    chainId: config.CHAIN_ID,
    rpc: config.RPC,
    explorer: config.EXPLORER,
    hypePerUsd: config.HYPE_PER_USD.toString(),
    hypeUsd: Number(config.HYPE_USD),
    claimGasReserve: config.CLAIM_GAS_RESERVE.toString(),
    proof: { deposit: "", claim: "" },
  };
  const jsonPath = path.join(__dirname, "..", "deployments", "elysium-testnet.json");
  fs.mkdirSync(path.dirname(jsonPath), { recursive: true });
  fs.writeFileSync(jsonPath, JSON.stringify(file, null, 2) + "\n");
  const js = `window.SEALED = ${JSON.stringify({
    networkName: "Elysium testnet",
    networkLabel: "Elysium testnet",
    chainId: file.chainId,
    chainIdHex: "0x185d9",
    rpc: file.rpc,
    explorer: file.explorer,
    pool: file.pool,
    feeRecipient: file.feeRecipient,
    hypeUsd: file.hypeUsd,
    proof: file.proof,
    ledger: [
      ["vault", "9b10…77aa", "0.50 HYPE"],
      ["vault", "c4e2…18fd", "1.00 HYPE"],
      ["vault", "71ab…09c3", "5.00 HYPE"],
      ["vault", "e80d…44b1", "0.25 HYPE"],
    ],
  }, null, 2)};\n`;
  fs.writeFileSync(path.join(__dirname, "..", "deployment.js"), js);
}

async function main() {
  if (network.name !== "elysium") throw new Error("Deploy with npm run deploy.");
  const [deployer] = await ethers.getSigners();
  const balance = await ethers.provider.getBalance(deployer.address);
  if (balance < ethers.parseEther("0.01")) {
    writeDeployment("");
    throw new Error("Deployer " + deployer.address + " needs testnet HYPE. Balance is " + ethers.formatEther(balance) + ".");
  }
  const Pool = await ethers.getContractFactory("SealedPool");
  const pool = await Pool.deploy(config.FEE_RECIPIENT, config.HYPE_PER_USD, config.CLAIM_GAS_RESERVE);
  await pool.waitForDeployment();
  const address = await pool.getAddress();
  writeDeployment(address);
  console.log("Vault", address);
  console.log("Deployer", deployer.address);
  console.log("Owner", config.FEE_RECIPIENT);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
