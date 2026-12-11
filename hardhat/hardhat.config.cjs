const { HardhatUserConfig } = require("hardhat/config");
require("@nomicfoundation/hardhat-ethers");
const dotenv = require("dotenv");

dotenv.config();

const PRIVATE_KEY = process.env.PRIVATE_KEY
  ? `0x${process.env.PRIVATE_KEY.replace(/^0x/, "")}`
  : undefined;

const accounts = PRIVATE_KEY ? [PRIVATE_KEY] : [];

const config = {
  solidity: {
    version: "0.8.19",
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    localhost: { url: "http://127.0.0.1:8545" },
    hardhat:   { chainId: 1337 },
    fuji: {
      url:      process.env.FUJI_RPC_URL || "https://api.avax-test.network/ext/bc/C/rpc",
      accounts,
      chainId:  43113,
    },
    hoodi: {
      url:      process.env.HOODI_RPC_URL || "https://ethereum-hoodi-rpc.publicnode.com",
      accounts,
      chainId:  560048,
    },
  },
  etherscan: {
    apiKey: {
      fuji:  process.env.SNOWTRACE_API_KEY  || "verifyContract",
      hoodi: process.env.ETHERSCAN_API_KEY  || "verifyContract",
    },
    customChains: [
      {
        network: "fuji",
        chainId: 43113,
        urls: {
          apiURL:     "https://api-testnet.snowtrace.io/api",
          browserURL: "https://testnet.snowtrace.io",
        },
      },
      {
        network: "hoodi",
        chainId: 560048,
        urls: {
          apiURL:     "https://api-hoodi.etherscan.io/api",
          browserURL: "https://hoodi.etherscan.io",
        },
      },
    ],
  },
  paths: {
    sources:   "./contracts",
    tests:     "./test",
    cache:     "./cache",
    artifacts: "./artifacts",
  },
};

module.exports = config;
