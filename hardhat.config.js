require("@nomicfoundation/hardhat-ethers");
require("@nomicfoundation/hardhat-chai-matchers");
require("@nomicfoundation/hardhat-verify");
require("dotenv").config();

const accounts = process.env.DEPLOYER_KEY ? [process.env.DEPLOYER_KEY] : [];

module.exports = {
  solidity: "0.8.24",
  networks: {
    elysium: {
      url: "https://rpc.elysium.kinetiq.xyz",
      chainId: 99901,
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
        chainId: 99901,
        urls: {
          apiURL: "https://elysium.kinetiq.xyz/api/verify",
          browserURL: "https://elysium.kinetiq.xyz",
        },
      },
    ],
  },
};
