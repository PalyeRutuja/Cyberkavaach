const hre = require("hardhat");
const { ethers } = hre;

async function main() {
  console.log("🚀 Deploying MerkleRootStorage...");

  // Get signer
  const signers = await ethers.getSigners();
  if (signers.length === 0) {
    console.error("❌ No signers found!");
    console.error("   Please set PRIVATE_KEY in your .env file");
    console.error("   Example: PRIVATE_KEY=abc123... (without 0x prefix)");
    process.exit(1);
  }
  const [deployer] = signers;
  console.log("📝 Deploying from account:", deployer.address);

  // Get account balance
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("💰 Account balance:", ethers.formatEther(balance), "ETH");

  // Deploy contract
  const MerkleRootStorage = await ethers.getContractFactory("MerkleRootStorage");
  const contract = await MerkleRootStorage.deploy();

  await contract.waitForDeployment();

  const deploymentAddress = await contract.getAddress();
  console.log("✅ MerkleRootStorage deployed to:", deploymentAddress);

  // Save deployment info
  const network = await ethers.provider.getNetwork();
  const deploymentInfo = {
    network: network.name,
    chainId: network.chainId.toString(),
    contractAddress: deploymentAddress,
    deployer: deployer.address,
    deploymentTime: new Date().toISOString(),
    blockNumber: await ethers.provider.getBlockNumber(),
  };

  console.log("\n📋 Deployment Info:");
  console.log(JSON.stringify(deploymentInfo, null, 2));

  console.log("\n✨ Deployment completed successfully!");
  console.log("\n📝 Add to your .env file:");
  console.log(`NEXT_PUBLIC_MERKLE_CONTRACT_ADDRESS=${deploymentAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
