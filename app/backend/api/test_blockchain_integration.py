"""
Integration tests for CyberKavach blockchain system
Tests merkle trees, blockchain service, and FastAPI endpoints
"""

import pytest
import sys
from pathlib import Path
from datetime import datetime

# Add parent to path
sys.path.insert(0, str(Path(__file__).parent))

from merkle_builder import MerkleTree, MerkleTreeBuilder
from blockchain_service import BlockchainService


class TestMerkleTreeBuilder:
    """Test merkle tree construction and verification"""
    
    def setup_method(self):
        """Setup test data"""
        
        self.test_hashes = [
            MerkleTree.create_leaf_hash(f"threat_{i}")
            for i in range(10)
        ]
    
    def test_merkle_tree_creation(self):
        """Test creating a merkle tree from hashes"""
        
        tree = MerkleTree(self.test_hashes)
        
        assert tree.root is not None
        assert len(tree.leaves) == 10
        assert tree.get_root().startswith('0x')
    
    def test_merkle_proof_generation(self):
        """Test generating proof for a leaf"""
        
        tree = MerkleTree(self.test_hashes)
        
        # Get proof for first leaf
        proof = tree.get_proof(0)
        
        assert isinstance(proof, list)
        assert len(proof) > 0
        assert all(p.startswith('0x') for p in proof)
    
    def test_merkle_proof_verification(self):
        """Test verifying a proof"""
        
        tree = MerkleTree(self.test_hashes)
        
        leaf = self.test_hashes[0]
        proof = tree.get_proof(0)
        
        # This should verify
        is_valid = tree.verify_proof(leaf, 0, proof)
        assert is_valid is True
    
    def test_merkle_proof_fails_for_wrong_leaf(self):
        """Test that wrong leaf fails verification"""
        
        tree = MerkleTree(self.test_hashes)
        
        wrong_leaf = MerkleTree.create_leaf_hash("wrong_data")
        proof = tree.get_proof(0)
        
        is_valid = tree.verify_proof(wrong_leaf, 0, proof)
        assert is_valid is False
    
    def test_merkle_builder_from_hashes(self):
        """Test using MerkleTreeBuilder"""
        
        builder = MerkleTreeBuilder()
        result = builder.build_from_hashes(self.test_hashes)
        
        assert 'merkle_root' in result
        assert 'proofs' in result
        assert len(result['proofs']) == 10
        assert result['leaf_count'] == 10
    
    def test_merkle_builder_verify(self):
        """Test verification using builder"""
        
        builder = MerkleTreeBuilder()
        result = builder.build_from_hashes(self.test_hashes)
        
        # Get first proof
        first_proof = result['proofs'][0]
        
        is_valid = builder.verify_leaf(
            first_proof['leaf'],
            first_proof['leaf_index'],
            first_proof['proof_path'],
            result['merkle_root']
        )
        
        assert is_valid is True
    
    def test_merkle_builder_batch_hashes(self):
        """Test batching hashes"""
        
        hashes_200 = [
            MerkleTree.create_leaf_hash(f"threat_{i}")
            for i in range(200)
        ]
        
        builder = MerkleTreeBuilder()
        batches = builder.batch_hashes(hashes_200, batch_size=100)
        
        assert len(batches) == 2
        assert len(batches[0]) == 100
        assert len(batches[1]) == 100


class TestBlockchainService:
    """Test blockchain service interactions"""
    
    def setup_method(self):
        """Setup test service"""
        
        # Note: These tests require a running Hardhat node
        # or will be skipped if not available
        
        self.contract_address = "0x0000000000000000000000000000000000000000"  # Placeholder
        self.rpc_url = "http://localhost:8545"  # Hardhat default
        self.private_key = "0x" + "1" * 64  # Placeholder
        
        try:
            self.service = BlockchainService(
                contract_address=self.contract_address,
                rpc_url=self.rpc_url,
                private_key=self.private_key
            )
            self.has_service = True
        except Exception as e:
            print(f"Note: Skipping BlockchainService tests - {str(e)}")
            self.has_service = False
    
    @pytest.mark.skipif(
        not hasattr(pytest, 'has_service') or not pytest.has_service,
        reason="Hardhat node not running"
    )
    def test_blockchain_service_init(self):
        """Test service initialization"""
        
        if not self.has_service:
            pytest.skip("Hardhat not available")
        
        assert self.service.contract_address == self.contract_address
        assert self.service.rpc_url == self.rpc_url


class TestIntegration:
    """Test full integration flow"""
    
    def test_detection_to_blockchain_flow(self):
        """Test complete flow: detection -> batch -> blockchain"""
        
        # Step 1: Create detections
        detections = []
        for i in range(10):
            hash_input = f"detection_{i}:deepfake:confidence_0.95"
            leaf_hash = MerkleTree.create_leaf_hash(hash_input)
            detections.append({
                'id': i,
                'hash': leaf_hash,
                'confidence': 0.95
            })
        
        # Step 2: Extract hashes
        leaf_hashes = [d['hash'] for d in detections]
        
        # Step 3: Build merkle tree
        builder = MerkleTreeBuilder()
        tree_result = builder.build_from_hashes(leaf_hashes)
        
        # Verify tree structure
        assert tree_result['merkle_root'].startswith('0x')
        assert tree_result['leaf_count'] == 10
        assert len(tree_result['proofs']) == 10
        
        # Step 4: Verify first detection
        first_proof = tree_result['proofs'][0]
        is_verified = builder.verify_leaf(
            first_proof['leaf'],
            first_proof['leaf_index'],
            first_proof['proof_path'],
            tree_result['merkle_root']
        )
        
        assert is_verified is True
    
    def test_leaf_hash_consistency(self):
        """Test that leaf hashes are consistent"""
        
        data = "threat_data_12345"
        
        hash1 = MerkleTree.create_leaf_hash(data)
        hash2 = MerkleTree.create_leaf_hash(data)
        
        assert hash1 == hash2
    
    def test_large_batch_processing(self):
        """Test processing a large batch (100 threats)"""
        
        batch_hashes = [
            MerkleTree.create_leaf_hash(f"threat_{i}:deepfake")
            for i in range(100)
        ]
        
        builder = MerkleTreeBuilder()
        result = builder.build_from_hashes(batch_hashes)
        
        # Verify batch properties
        assert result['leaf_count'] == 100
        assert len(result['proofs']) == 100
        assert result['merkle_root'].startswith('0x')
        
        # Verify random proofs
        for idx in [0, 50, 99]:
            proof = result['proofs'][idx]
            is_valid = builder.verify_leaf(
                proof['leaf'],
                proof['leaf_index'],
                proof['proof_path'],
                result['merkle_root']
            )
            assert is_valid is True


class TestMerkleProofPaths:
    """Test merkle proof path correctness"""
    
    def test_proof_path_lengths(self):
        """Test that proof path lengths are correct"""
        
        # For a tree with 16 leaves, max proof length is log2(16) = 4
        hashes_16 = [
            MerkleTree.create_leaf_hash(f"threat_{i}")
            for i in range(16)
        ]
        
        tree = MerkleTree(hashes_16)
        
        for i in range(16):
            proof = tree.get_proof(i)
            # Proof length should be <= log2(leaf_count)
            assert len(proof) <= 4
    
    def test_proof_path_efficiency(self):
        """Test that merkle tree provides efficient proofs"""
        
        # For 100 leaves, proof should be roughly log2(100) ≈ 7 hashes
        hashes_100 = [
            MerkleTree.create_leaf_hash(f"threat_{i}")
            for i in range(100)
        ]
        
        tree = MerkleTree(hashes_100)
        
        for i in range(0, 100, 10):
            proof = tree.get_proof(i)
            # Should be log2(100) ≈ 7 siblings
            assert len(proof) <= 8


class TestEdgeCases:
    """Test edge cases and error handling"""
    
    def test_empty_tree_raises_error(self):
        """Test that empty tree raises error"""
        
        with pytest.raises(ValueError):
            MerkleTree([])
    
    def test_single_leaf_tree(self):
        """Test tree with single leaf"""
        
        leaf = MerkleTree.create_leaf_hash("single_threat")
        tree = MerkleTree([leaf])
        
        proof = tree.get_proof(0)
        assert len(proof) == 0  # Root = leaf, no proof needed
    
    def test_odd_number_of_leaves(self):
        """Test that odd leaf count is handled"""
        
        # 7 leaves (odd)
        leaves = [
            MerkleTree.create_leaf_hash(f"threat_{i}")
            for i in range(7)
        ]
        
        tree = MerkleTree(leaves)
        
        # All proofs should verify
        for i in range(7):
            proof = tree.get_proof(i)
            is_valid = tree.verify_proof(leaves[i], i, proof)
            assert is_valid is True
    
    def test_invalid_proof_fails(self):
        """Test that invalid proof fails verification"""
        
        leaves = [
            MerkleTree.create_leaf_hash(f"threat_{i}")
            for i in range(5)
        ]
        
        tree = MerkleTree(leaves)
        proof = tree.get_proof(0)
        
        # Corrupt the proof
        bad_proof = [p[:20] + "ff" + p[22:] for p in proof]
        
        is_valid = tree.verify_proof(leaves[0], 0, bad_proof)
        assert is_valid is False


if __name__ == "__main__":
    # Run tests
    pytest.main([__file__, "-v", "--tb=short"])
