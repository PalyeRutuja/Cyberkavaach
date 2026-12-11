import hre from "hardhat";
const { ethers } = hre;

async function main() {
  console.log("🚀 Deploying CyberKavachMerkleRegistry...");

  // Get signer
  const [deployer] = await ethers.getSigners();
  console.log("📝 Deploying from account:", deployer.address);

  // Get account balance
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log("💰 Account balance:", ethers.formatEther(balance), "ETH");

  // Deploy contract
  const CyberKavachMerkleRegistry = await ethers.getContractFactory("CyberKavachMerkleRegistry");
  const contract = await CyberKavachMerkleRegistry.deploy();

  await contract.waitForDeployment();

  const deploymentAddress = await contract.getAddress();
  console.log("✅ CyberKavachMerkleRegistry deployed to:", deploymentAddress);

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

  // Verify some initial state
  console.log("\n🔍 Initial State Check:");
  const totalThreats = await contract.totalThreats();
  const stats = await contract.getThreatStats();
  console.log("Total threats:", totalThreats.toString());
  console.log("Statistics:", {
    totalBatches: stats.totalBatches.toString(),
    totalThreats: stats.totalThreats.toString(),
    deepfakeCount: stats.deepfakeCount.toString(),
    phishingCount: stats.phishingCount.toString(),
    promptInjectionCount: stats.promptInjectionCount.toString(),
    honeypotCount: stats.honeypotCount.toString(),
  });

  // Check if deployer is admin
  const isAdmin = await contract.admins(deployer.address);
  console.log("Deployer is admin:", isAdmin);

  console.log("\n✨ Deployment completed successfully!");
  console.log("\n🔗 View on Snowtrace:");
  console.log(`https://testnet.snowtrace.io/address/${deploymentAddress}`);
  console.log("\n📝 Add to your .env file:");
  console.log(`CYBERKAVACH_REGISTRY=${deploymentAddress}`);
  console.log(`FUJI_RPC_URL=https://api.avax-test.network/ext/bc/C/rpc`);
  console.log("\n📝 To verify contract on Snowtrace:");
  console.log(`npx hardhat verify --network fuji ${deploymentAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
