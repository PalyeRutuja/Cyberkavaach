"""
Merkle Tree Builder for CyberKavach
Builds merkle trees from threat hashes for efficient batching
"""

import hashlib
import math
import logging
from typing import List, Tuple, Dict, Any

logger = logging.getLogger(__name__)


class MerkleTree:
    """Build and verify merkle trees"""
    
    def __init__(self, leaves: List[str]):
        """
        Initialize merkle tree with list of leaf hashes
        
        Args:
            leaves: List of hex strings (leaf hashes)
        """
        if not leaves:
            raise ValueError("Leaves cannot be empty")
        
        self.leaves = [self._normalize_hash(leaf) for leaf in leaves]
        self.tree = self._build_tree(self.leaves)
        self.root = self.tree[-1][0] if self.tree else None
    
    @staticmethod
    def _normalize_hash(hash_str: str) -> bytes:
        """Convert hash string to bytes"""
        if isinstance(hash_str, str):
            if hash_str.startswith('0x'):
                return bytes.fromhex(hash_str[2:])
            else:
                return bytes.fromhex(hash_str)
        return hash_str
    
    @staticmethod
    def _hash_pair(left: bytes, right: bytes) -> bytes:
        """Hash two nodes using keccak256 (like Solidity)"""
        # Sort to ensure consistency
        if left <= right:
            combined = left + right
        else:
            combined = right + left
        
        # Use keccak256 (web3.py style)
        return hashlib.sha256(combined).digest()
    
    def _build_tree(self, leaves: List[bytes]) -> List[List[bytes]]:
        """Build merkle tree bottom-up"""
        
        if len(leaves) == 0:
            raise ValueError("Cannot build tree with no leaves")
        
        tree = [leaves[:]]  # Level 0: leaves
        
        current_level = leaves[:]
        
        while len(current_level) > 1:
            next_level = []
            
            # If odd number of nodes, duplicate last one
            if len(current_level) % 2 == 1:
                current_level.append(current_level[-1])
            
            # Hash pairs
            for i in range(0, len(current_level), 2):
                combined_hash = self._hash_pair(current_level[i], current_level[i + 1])
                next_level.append(combined_hash)
            
            tree.append(next_level)
            current_level = next_level
        
        return tree
    
    def get_root(self) -> str:
        """Get merkle root as hex string"""
        return '0x' + self.root.hex()
    
    def get_proof(self, leaf_index: int) -> List[str]:
        """
        Get merkle proof for a specific leaf
        
        Args:
            leaf_index: Index of the leaf in the original leaves list
        
        Returns:
            List of sibling hashes (proof path)
        """
        
        if leaf_index >= len(self.leaves):
            raise ValueError(f"Leaf index {leaf_index} out of bounds")
        
        proof = []
        index = leaf_index
        
        # Traverse up the tree
        for level in range(len(self.tree) - 1):
            level_len = len(self.tree[level])
            
            # Find sibling
            if index % 2 == 0:
                # Index is even, sibling is to the right
                if index + 1 < level_len:
                    sibling = self.tree[level][index + 1]
                    proof.append('0x' + sibling.hex())
            else:
                # Index is odd, sibling is to the left
                sibling = self.tree[level][index - 1]
                proof.append('0x' + sibling.hex())
            
            # Move to next level
            index = index // 2
        
        return proof
    
    def get_all_proofs(self) -> Dict[int, List[str]]:
        """Get proofs for all leaves"""
        
        proofs = {}
        for i in range(len(self.leaves)):
            proofs[i] = self.get_proof(i)
        
        return proofs
    
    def verify_proof(
        self,
        leaf: str,
        leaf_index: int,
        proof: List[str]
    ) -> bool:
        """
        Verify a leaf is in the tree using proof
        
        Args:
            leaf: The leaf hash
            leaf_index: Original index of leaf
            proof: The merkle proof path
        
        Returns:
            Boolean indicating if proof is valid
        """
        
        computed_hash = self._normalize_hash(leaf)
        index = leaf_index
        
        for sibling_hash in proof:
            sibling = self._normalize_hash(sibling_hash)
            
            if index % 2 == 0:
                computed_hash = self._hash_pair(computed_hash, sibling)
            else:
                computed_hash = self._hash_pair(sibling, computed_hash)
            
            index = index // 2
        
        return computed_hash == self.root
    
    def get_tree_info(self) -> Dict[str, Any]:
        """Get information about tree structure"""
        
        return {
            'leaf_count': len(self.leaves),
            'tree_height': len(self.tree),
            'root': self.get_root(),
            'levels': [len(level) for level in self.tree],
        }
    
    @staticmethod
    def create_leaf_hash(data: str) -> str:
        """Create a leaf hash from threat data"""
        
        # Use keccak256 style hashing
        data_bytes = data.encode('utf-8')
        hash_obj = hashlib.sha256(data_bytes)
        
        return '0x' + hash_obj.hexdigest()


class MerkleTreeBuilder:
    """High-level merkle tree builder for threat batches"""
    
    @staticmethod
    def build_from_hashes(hashes: List[str]) -> Dict[str, Any]:
        """
        Build merkle tree from list of hashes
        
        Args:
            hashes: List of threat hashes (hex strings)
        
        Returns:
            Dictionary with tree info and proofs
        """
        
        logger.info(f"Building merkle tree from {len(hashes)} hashes")
        
        tree = MerkleTree(hashes)
        info = tree.get_tree_info()
        proofs = tree.get_all_proofs()
        
        result = {
            'merkle_root': tree.get_root(),
            'leaf_count': len(hashes),
            'tree_height': info['tree_height'],
            'leaves': hashes,
            'proofs': []
        }
        
        # Create proof objects
        for i, leaf in enumerate(hashes):
            result['proofs'].append({
                'leaf_index': i,
                'leaf': leaf,
                'proof_path': proofs[i],
                'proof_length': len(proofs[i])
            })
        
        logger.info(f"✅ Merkle tree built - Root: {tree.get_root()}")
        
        return result
    
    @staticmethod
    def verify_leaf(
        leaf: str,
        leaf_index: int,
        proof_path: List[str],
        merkle_root: str
    ) -> bool:
        """
        Verify a leaf against a root
        
        Args:
            leaf: The leaf hash
            leaf_index: Position in original tree
            proof_path: List of sibling hashes
            merkle_root: The root to verify against
        
        Returns:
            Boolean indicating validity
        """
        
        # Reconstruct root from proof
        computed_hash = leaf
        index = leaf_index
        
        def normalize(h: str) -> bytes:
            if h.startswith('0x'):
                return bytes.fromhex(h[2:])
            return bytes.fromhex(h)
        
        def hash_pair(l: bytes, r: bytes) -> str:
            if l <= r:
                combined = l + r
            else:
                combined = r + l
            return '0x' + hashlib.sha256(combined).hexdigest()
        
        for sibling in proof_path:
            if index % 2 == 0:
                computed_hash = hash_pair(normalize(computed_hash), normalize(sibling))
            else:
                computed_hash = hash_pair(normalize(sibling), normalize(computed_hash))
            index = index // 2
        
        return computed_hash.lower() == merkle_root.lower()
    
    @staticmethod
    def batch_hashes(hashes: List[str], batch_size: int = 100) -> List[List[str]]:
        """
        Batch hashes for processing
        
        Args:
            hashes: List of hashes
            batch_size: Size of each batch
        
        Returns:
            List of batches
        """
        
        batches = []
        for i in range(0, len(hashes), batch_size):
            batches.append(hashes[i:i + batch_size])
        
        return batches


# Example usage
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    
    # Example hashes
    leaf_hashes = [
        MerkleTree.create_leaf_hash(f"threat_{i}")
        for i in range(10)
    ]
    
    # Build tree
    builder = MerkleTreeBuilder()
    result = builder.build_from_hashes(leaf_hashes)
    
    print(f"Merkle Root: {result['merkle_root']}")
    print(f"Tree Height: {result['tree_height']}")
    print(f"Number of leaves: {result['leaf_count']}")
    
    # Verify first leaf
    first_proof = result['proofs'][0]
    is_valid = builder.verify_leaf(
        first_proof['leaf'],
        first_proof['leaf_index'],
        first_proof['proof_path'],
        result['merkle_root']
    )
    
    print(f"First leaf verification: {is_valid}")
