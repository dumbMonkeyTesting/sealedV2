const { ethers } = require("ethers");

const FEE_RECIPIENT = "0x630003591c5A336D5b0c3c08affac7a37b4f1637";
const CHAIN_ID = 99801;
const RPC = process.env.ELYSIUM_RPC || "https://testnet-rpc.elysium.kinetiq.xyz";
const EXPLORER = "https://testnet.elysium.kinetiq.xyz";
const HYPE_USD = 64n;
const HYPE_PER_USD = ethers.parseEther("1") / HYPE_USD;
const CLAIM_GAS_RESERVE = ethers.parseEther("0.0002");

module.exports = {
  FEE_RECIPIENT,
  CHAIN_ID,
  RPC,
  EXPLORER,
  HYPE_USD,
  HYPE_PER_USD,
  CLAIM_GAS_RESERVE,
};
