require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");
require("@nomicfoundation/hardhat-verify");
require("dotenv").config();

const accounts = process.env.DEPLOYER_KEY ? [process.env.DEPLOYER_KEY] : [];

module.exports = {
  solidity: "0.8.24",
  networks: {
    elysium: {
      url: process.env.ELYSIUM_RPC || "https://testnet-rpc.elysium.kinetiq.xyz",
      chainId: 99801,
      accounts,
    },
  },
  etherscan: {
    apiKey: {
      elysium: "placeholder",
    },
    customChains: [
      {
        network: "elysium",
        chainId: 99801,
        urls: {
          apiURL: "https://testnet.elysium.kinetiq.xyz/api/verify",
          browserURL: "https://testnet.elysium.kinetiq.xyz",
        },
      },
    ],
  },
};
