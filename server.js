const fs = require("fs");
const path = require("path");
require("dotenv").config();
const express = require("express");
const { ethers } = require("ethers");
const config = require("./lib/network");

const abi = [
  "function feeMode() view returns (uint8)",
  "function usdFee() view returns (uint256)",
  "function hypePerUsd() view returns (uint256)",
  "function feeBps() view returns (uint256)",
  "function flatHypeFee() view returns (uint256)",
  "function claimGasReserve() view returns (uint256)",
  "function notes(address) view returns (uint128 payout, uint128 reserve, bool exists, bool claimed)",
  "function quote(uint256 payout) view returns (uint256 fee, uint256 reserve, uint256 total)",
  "function claim(address note, address recipient, bytes signature)",
];
const deploymentPath = path.join(__dirname, "deployments", "elysium-testnet.json");
const port = Number(process.env.PORT || 8787);

function readDeployment() {
  if (!fs.existsSync(deploymentPath)) return null;
  return JSON.parse(fs.readFileSync(deploymentPath, "utf8"));
}

function provider() {
  return new ethers.JsonRpcProvider(config.RPC, config.CHAIN_ID);
}

function poolContract(signer) {
  const deployment = readDeployment();
  if (!deployment || !deployment.pool) return null;
  return new ethers.Contract(deployment.pool, abi, signer || provider());
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "4kb" }));

app.get("/vendor/ethers.umd.min.js", (req, res) => {
  res.sendFile(path.join(__dirname, "node_modules", "ethers", "dist", "ethers.umd.min.js"));
});

app.get("/app", (req, res) => {
  res.sendFile(path.join(__dirname, "app", "index.html"));
});

app.get("/api/status", async (req, res) => {
  const deployment = readDeployment();
  const body = {
    pool: deployment && deployment.pool ? deployment.pool : "",
    feeRecipient: config.FEE_RECIPIENT,
    network: "Elysium testnet",
    chainId: config.CHAIN_ID,
    explorer: config.EXPLORER,
    hypeUsd: Number(config.HYPE_USD),
    feeLabel: "$1",
    balance: "",
  };
  try {
    const contract = poolContract();
    if (contract) {
      const [mode, usdFee, hypePerUsd, bps, flat, reserve, balance] = await Promise.all([
        contract.feeMode(),
        contract.usdFee(),
        contract.hypePerUsd(),
        contract.feeBps(),
        contract.flatHypeFee(),
        contract.claimGasReserve(),
        provider().getBalance(deployment.pool),
      ]);
      body.balance = ethers.formatEther(balance);
      body.claimGasReserve = ethers.formatEther(reserve);
      if (mode === 1n) body.feeLabel = (Number(bps) / 100).toString() + "%";
      else if (mode === 2n) body.feeLabel = ethers.formatEther(flat) + " HYPE";
      else body.feeLabel = "$" + ethers.formatEther(usdFee);
      body.hypePerUsd = ethers.formatEther(hypePerUsd);
    }
  } catch (error) {
    body.balance = "";
  }
  res.json(body);
});

app.get("/api/quote", async (req, res) => {
  try {
    const contract = poolContract();
    if (!contract) return res.status(503).json({ error: "The vault is not deployed." });
    const payout = ethers.parseEther(String(req.query.payout || "0"));
    if (payout <= 0n) return res.status(400).json({ error: "Enter an amount." });
    const [fee, reserve, total] = await contract.quote(payout);
    res.json({
      payout: ethers.formatEther(payout),
      fee: ethers.formatEther(fee),
      reserve: ethers.formatEther(reserve),
      total: ethers.formatEther(total),
    });
  } catch (error) {
    res.status(400).json({ error: "Enter an amount." });
  }
});

let queue = Promise.resolve();
function enqueue(job) {
  const run = queue.then(job, job);
  queue = run.then(() => {}, () => {});
  return run;
}

app.post("/api/claim", async (req, res) => {
  const note = req.body && req.body.note;
  const recipient = req.body && req.body.recipient;
  const signature = req.body && req.body.signature;
  if (!ethers.isAddress(note) || !ethers.isAddress(recipient) || typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    return res.status(400).json({ error: "The claim is incomplete." });
  }
  const contract = poolContract();
  if (!contract) return res.status(503).json({ error: "The vault is not deployed." });
  const key = process.env.RELAYER_KEY || process.env.DEPLOYER_KEY;
  if (!key) return res.status(503).json({ error: "The relayer key is missing." });
  try {
    const stored = await contract.notes(note);
    if (!stored.exists || stored.claimed) return res.status(400).json({ error: "That key has no open deposit." });
    const payload = ethers.AbiCoder.defaultAbiCoder().encode(
      ["uint256", "address", "address", "address"],
      [config.CHAIN_ID, await contract.getAddress(), note, recipient],
    );
    const digest = ethers.hashMessage(ethers.getBytes(ethers.keccak256(payload)));
    const signer = ethers.recoverAddress(digest, signature);
    if (signer.toLowerCase() !== note.toLowerCase()) return res.status(400).json({ error: "The key does not match this claim." });
    const hash = await enqueue(async () => {
      const wallet = new ethers.Wallet(key, provider());
      const signed = poolContract(wallet);
      const tx = await signed.claim(note, recipient, signature);
      const receipt = await tx.wait();
      return receipt.hash;
    });
    res.json({ hash, explorer: config.EXPLORER + "/tx/" + hash });
  } catch (error) {
    const message = error && error.shortMessage ? error.shortMessage : "The claim failed.";
    res.status(400).json({ error: message });
  }
});

app.use((req, res, next) => {
  if (req.path.includes("..") || req.path.startsWith("/.") || req.path.startsWith("/node_modules") || req.path.startsWith("/contracts") || req.path.startsWith("/test") || req.path.startsWith("/cache") || req.path.startsWith("/artifacts") || req.path.startsWith("/scripts") || req.path.startsWith("/lib") || req.path.startsWith("/reference")) {
    return res.status(404).end();
  }
  next();
});
app.use(express.static(path.join(__dirname), { dotfiles: "deny", index: "index.html" }));

app.listen(port, "127.0.0.1", () => {
  console.log("http://127.0.0.1:" + port);
});
