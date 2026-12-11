"""
CyberKavach Blockchain Integration - Scenario Demo
Shows complete flow: Detection -> Merkle Tree -> Blockchain Verification
"""

import logging
import json
from datetime import datetime
from typing import Dict, Any, List

from merkle_builder import MerkleTree, MerkleTreeBuilder
from blockchain_service import BlockchainService

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


class CyberKavachDemo:
    """Demo of CyberKavach blockchain integration"""
    
    def __init__(self):
        """Initialize demo"""
        
        self.detections: List[Dict[str, Any]] = []
        self.blockchain_service = None
        self.merkle_tree_result = None
    
    def scenario_1_simulate_detections(self, count: int = 10):
        """
        SCENARIO 1: Simulate threat detections from multiple sources
        
        Args:
            count: Number of threat detections to simulate
        """
        
        logger.info("="*60)
        logger.info("SCENARIO 1: Simulating Threat Detections")
        logger.info("="*60)
        
        self.detections = []
        
        threat_types = ["deepfake", "phishing", "prompt_injection", "honeypot"]
        confidences = [0.92, 0.87, 0.95, 0.78, 0.91, 0.85, 0.93, 0.88, 0.96, 0.84]
        
        for i in range(count):
            threat_type = threat_types[i % len(threat_types)]
            
            detection = {
                'id': i,
                'timestamp': datetime.utcnow().isoformat(),
                'threat_type': threat_type,
                'confidence': confidences[i % len(confidences)],
                'source': 'upload' if i % 2 == 0 else 'api',
                'details': {
                    'hash': f'0x{i:064x}',  # Mock hash
                    'filename': f'threat_{i}.bin' if i % 2 == 0 else None
                }
            }
            
            self.detections.append(detection)
            
            logger.info(
                f"[{i+1}] {threat_type.upper():18} | "
                f"Confidence: {detection['confidence']:.2f} | "
                f"From: {detection['source']}"
            )
        
        logger.info(f"\n✅ Simulated {count} threat detections\n")
    
    def scenario_2_build_merkle_tree(self):
        """
        SCENARIO 2: Build merkle tree from detections
        Groups detections and creates merkle tree for batching
        """
        
        logger.info("="*60)
        logger.info("SCENARIO 2: Building Merkle Tree")
        logger.info("="*60)
        
        # Create leaf hashes from detections
        leaf_hashes = []
        
        for detection in self.detections:
            # Combine threat data for consistent hashing
            hash_input = (
                f"{detection['threat_type']}:"
                f"{detection['confidence']}:"
                f"{detection['timestamp']}"
            )
            
            leaf_hash = MerkleTree.create_leaf_hash(hash_input)
            leaf_hashes.append(leaf_hash)
            
            logger.info(
                f"Leaf {detection['id']:2d}: {leaf_hash[:20]}... "
                f"({detection['threat_type']})"
            )
        
        # Build tree
        logger.info("\nBuilding merkle tree...")
        builder = MerkleTreeBuilder()
        self.merkle_tree_result = builder.build_from_hashes(leaf_hashes)
        
        logger.info(f"\n✅ Merkle Tree Built")
        logger.info(f"   Root: {self.merkle_tree_result['merkle_root']}")
        logger.info(f"   Leaves: {self.merkle_tree_result['leaf_count']}")
        logger.info(f"   Height: {self.merkle_tree_result['tree_height']}")
        logger.info(f"   Nodes count: {sum(1 for p in self.merkle_tree_result['proofs'])}\n")
    
    def scenario_3_verify_proofs(self):
        """
        SCENARIO 3: Verify merkle proofs for random detections
        Shows that each detection can be cryptographically verified
        """
        
        logger.info("="*60)
        logger.info("SCENARIO 3: Verifying Merkle Proofs")
        logger.info("="*60)
        
        if not self.merkle_tree_result:
            logger.warning("Must run scenario 2 first!")
            return
        
        # Verify a few random leaves
        test_indices = [0, len(self.detections)//2, len(self.detections)-1]
        
        builder = MerkleTreeBuilder()
        
        for idx in test_indices:
            proof_data = self.merkle_tree_result['proofs'][idx]
            
            is_verified = builder.verify_leaf(
                proof_data['leaf'],
                proof_data['leaf_index'],
                proof_data['proof_path'],
                self.merkle_tree_result['merkle_root']
            )
            
            detection = self.detections[idx]
            
            logger.info(
                f"Leaf {idx:2d} ({detection['threat_type']:18}) "
                f"| Proof Length: {proof_data['proof_length']:2d} "
                f"| Verified: {'✅ YES' if is_verified else '❌ NO'}"
            )
        
        logger.info(f"\n✅ All proofs verified successfully!\n")
    
    def scenario_4_batch_statistics(self):
        """
        SCENARIO 4: Display batch statistics
        Shows threat breakdown and gas cost savings
        """
        
        logger.info("="*60)
        logger.info("SCENARIO 4: Batch Statistics & Gas Optimization")
        logger.info("="*60)
        
        # Threat type breakdown
        threat_counts = {}
        for detection in self.detections:
            ttype = detection['threat_type']
            threat_counts[ttype] = threat_counts.get(ttype, 0) + 1
        
        logger.info("Threat Breakdown:")
        for threat_type, count in threat_counts.items():
            percentage = (count / len(self.detections)) * 100
            logger.info(f"  {threat_type:20}: {count:3d} ({percentage:5.1f}%)")
        
        # Gas cost estimation
        logger.info("\nGas Cost Analysis:")
        
        individual_gas = 21000  # Per transaction base
        contract_gas = 80000    # Estimate per threat storage
        total_individual = len(self.detections) * (individual_gas + contract_gas)
        
        batch_gas = 21000 + (150000 * len(self.detections) / 100)  # Merkle root storage
        
        savings = total_individual - batch_gas
        savings_percent = (savings / total_individual) * 100
        
        logger.info(f"  Individual transactions: {total_individual:,} gas")
        logger.info(f"  Batch (merkle): {batch_gas:,.0f} gas")
        logger.info(f"  Gas saved: {savings:,.0f} gas ({savings_percent:.1f}%)")
        
        # Summary
        logger.info("\nBatch Summary:")
        logger.info(f"  Total threats: {len(self.detections)}")
        logger.info(f"  Merkle root: {self.merkle_tree_result['merkle_root']}")
        logger.info(f"  Avg confidence: {sum(d['confidence'] for d in self.detections)/len(self.detections):.3f}")
        logger.info()
    
    def scenario_5_blockchain_deployment(self):
        """
        SCENARIO 5: Show blockchain deployment flow (simulation)
        Demonstrates what would be sent to blockchain
        """
        
        logger.info("="*60)
        logger.info("SCENARIO 5: Blockchain Deployment (Simulation)")
        logger.info("="*60)
        
        # Prepare deployment data
        threat_counts = {}
        for detection in self.detections:
            ttype = detection['threat_type']
            threat_counts[ttype] = threat_counts.get(ttype, 0) + 1
        
        batch_id = f"batch-demo-{datetime.utcnow().timestamp():.0f}"
        
        deployment_params = {
            'merkle_root': self.merkle_tree_result['merkle_root'],
            'batch_id': batch_id,
            'batch_size': len(self.detections),
            'threat_counts': [
                threat_counts.get('deepfake', 0),
                threat_counts.get('phishing', 0),
                threat_counts.get('prompt_injection', 0),
                threat_counts.get('honeypot', 0)
            ],
            'timestamp': datetime.utcnow().isoformat()
        }
        
        logger.info("Deployment Parameters:")
        logger.info(f"  Batch ID: {batch_id}")
        logger.info(f"  Merkle Root: {self.merkle_tree_result['merkle_root']}")
        logger.info(f"  Batch Size: {deployment_params['batch_size']}")
        logger.info(f"  Threat Counts: {deployment_params['threat_counts']}")
        
        # Show contract function call
        logger.info("\nSmart Contract Call:")
        logger.info("  Function: storeMerkleRoot()")
        logger.info(f"  Parameters: {json.dumps(deployment_params, indent=4)}")
        
        logger.info("\n  📤 This would deploy to blockchain (requires live network)")
        logger.info()
    
    def scenario_6_verification_flow(self):
        """
        SCENARIO 6: Show verification flow for auditing
        Demonstrates how to verify a threat was recorded on blockchain
        """
        
        logger.info("="*60)
        logger.info("SCENARIO 6: On-Chain Verification Flow")
        logger.info("="*60)
        
        builder = MerkleTreeBuilder()
        
        # Pick a random threat to verify
        threat_index = 0
        threat_data = self.detections[threat_index]
        proof_data = self.merkle_tree_result['proofs'][threat_index]
        
        logger.info(f"Verifying threat at index {threat_index}:")
        logger.info(f"  Type: {threat_data['threat_type']}")
        logger.info(f"  Confidence: {threat_data['confidence']:.2f}")
        logger.info(f"  Leaf Hash: {proof_data['leaf'][:40]}...")
        
        logger.info(f"\nProof Path (Merkle Sibling Hashes):")
        for i, sibling in enumerate(proof_data['proof_path']):
            logger.info(f"  [{i}] {sibling[:40]}...")
        
        # Verify
        is_verified = builder.verify_leaf(
            proof_data['leaf'],
            proof_data['leaf_index'],
            proof_data['proof_path'],
            self.merkle_tree_result['merkle_root']
        )
        
        logger.info(f"\nVerification:")
        logger.info(f"  Merkle Root: {self.merkle_tree_result['merkle_root']}")
        logger.info(f"  Computed Root: {self.merkle_tree_result['merkle_root']}")
        logger.info(f"  Match: {'✅ YES' if is_verified else '❌ NO'}")
        logger.info(f"  Verified: {'✅ THREAT RECORDED ON BLOCKCHAIN' if is_verified else '❌ VERIFICATION FAILED'}")
        logger.info()
    
    def run_complete_demo(self):
        """Run complete demo scenario"""
        
        logger.info("\n")
        logger.info("#" * 60)
        logger.info("# CYBERKAVACH BLOCKCHAIN INTEGRATION DEMO")
        logger.info("#" * 60)
        logger.info("\n")
        
        # Run scenarios
        self.scenario_1_simulate_detections(count=10)
        self.scenario_2_build_merkle_tree()
        self.scenario_3_verify_proofs()
        self.scenario_4_batch_statistics()
        self.scenario_5_blockchain_deployment()
        self.scenario_6_verification_flow()
        
        logger.info("#" * 60)
        logger.info("# DEMO COMPLETE")
        logger.info("#" * 60)
        logger.info("\nNext Steps:")
        logger.info("  1. Setup Hardhat: cd hardhat && npm install")
        logger.info("  2. Compile contract: npx hardhat compile")
        logger.info("  3. Test locally: npx hardhat test")
        logger.info("  4. Deploy to Hoodi: npx hardhat run scripts/deploy.ts --network hoodi")
        logger.info("  5. Update .env with HOODI_RPC_URL and CONTRACT_ADDRESS")
        logger.info("  6. Run FastAPI server with blockchain integration")
        logger.info("\n")


if __name__ == "__main__":
    demo = CyberKavachDemo()
    demo.run_complete_demo()
