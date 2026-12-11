"""
Blockchain Service for CyberKavach
Handles interaction with CyberKavachMerkleRegistry smart contract
"""

import json
import logging
from pathlib import Path
from typing import List, Tuple, Dict, Any
from web3 import Web3
from eth_account import Account
import os
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)


class BlockchainService:
    """Service to interact with CyberKavachMerkleRegistry contract"""

    def __init__(
        self,
        contract_address: str = None,
        rpc_url: str = None,
        private_key: str = None,
        abi_path: str = None
    ):
        """
        Initialize blockchain service
        
        Args:
            contract_address: Deployed contract address
            rpc_url: RPC endpoint URL
            private_key: Private key for signing transactions
            abi_path: Path to contract ABI JSON file
        """
        # Get config from environment or parameters
        self.contract_address = contract_address or os.getenv("CYBERKAVACH_REGISTRY")
        self.rpc_url = rpc_url or os.getenv("HOODI_RPC_URL", "http://127.0.0.1:8545")
        self.private_key = private_key or os.getenv("PRIVATE_KEY")
        
        if not self.contract_address:
            raise ValueError("Contract address not provided and not found in CYBERKAVACH_REGISTRY env var")
        
        if not self.private_key:
            raise ValueError("Private key not provided and not found in PRIVATE_KEY env var")
        
        # Initialize Web3
        self.w3 = Web3(Web3.HTTPProvider(self.rpc_url))
        
        if not self.w3.is_connected():
            raise ConnectionError(f"Failed to connect to {self.rpc_url}")
        
        logger.info(f"✅ Connected to {self.rpc_url}")
        
        # Load contract ABI
        if abi_path:
            with open(abi_path) as f:
                contract_json = json.load(f)
                abi = contract_json['abi']
        else:
            # Try to find ABI from hardhat artifacts
            artifact_path = Path(__file__).parent.parent.parent / "hardhat" / "artifacts" / "contracts" / "CyberKavachMerkleRegistry.sol" / "CyberKavachMerkleRegistry.json"
            if artifact_path.exists():
                with open(artifact_path) as f:
                    contract_json = json.load(f)
                    abi = contract_json['abi']
                logger.info(f"✅ Loaded ABI from {artifact_path}")
            else:
                raise FileNotFoundError(f"Contract ABI not found at {artifact_path}")
        
        # Initialize contract
        self.contract = self.w3.eth.contract(
            address=Web3.to_checksum_address(self.contract_address),
            abi=abi
        )
        
        # Initialize account
        self.account = Account.from_key(self.private_key)
        logger.info(f"✅ Account initialized: {self.account.address}")
    
    def _build_transaction(
        self,
        function_call,
        value: int = 0,
        gas_limit: int = None
    ) -> Dict[str, Any]:
        """Build a transaction"""
        
        nonce = self.w3.eth.get_transaction_count(self.account.address)
        gas_price = self.w3.eth.gas_price
        
        tx_dict = {
            'from': self.account.address,
            'nonce': nonce,
            'gasPrice': gas_price,
            'value': value,
        }
        
        if gas_limit:
            tx_dict['gas'] = gas_limit
        
        return function_call.build_transaction(tx_dict)
    
    def _send_transaction(self, tx: Dict[str, Any]) -> str:
        """Sign and send transaction, return tx hash"""
        
        signed_tx = self.w3.eth.account.sign_transaction(tx, self.private_key)
        tx_hash = self.w3.eth.send_raw_transaction(signed_tx.rawTransaction)
        
        logger.info(f"📤 Transaction sent: {tx_hash.hex()}")
        
        return tx_hash.hex()
    
    def _wait_for_receipt(self, tx_hash: str, timeout: int = 120) -> Dict[str, Any]:
        """Wait for transaction receipt"""
        
        logger.info(f"⏳ Waiting for transaction {tx_hash}...")
        
        receipt = self.w3.eth.wait_for_transaction_receipt(tx_hash, timeout=timeout)
        
        logger.info(f"✅ Transaction confirmed in block {receipt['blockNumber']}")
        
        return receipt
    
    def store_merkle_root(
        self,
        merkle_root: str,
        batch_id: str,
        batch_size: int,
        threat_counts: List[int],
        wait_for_receipt: bool = True
    ) -> Dict[str, Any]:
        """
        Store a merkle root batch on the blockchain
        
        Args:
            merkle_root: The merkle root hash (0x...)
            batch_id: Unique batch identifier (UUID)
            batch_size: Number of threats in batch
            threat_counts: [deepfake, phishing, prompt_injection, honeypot]
            wait_for_receipt: Whether to wait for transaction confirmation
        
        Returns:
            Dictionary with transaction info
        """
        
        logger.info(f"📝 Storing merkle root for batch {batch_id}")
        
        # Convert merkle root to bytes32
        if isinstance(merkle_root, str):
            if merkle_root.startswith('0x'):
                merkle_root_bytes = bytes.fromhex(merkle_root[2:])
            else:
                merkle_root_bytes = bytes.fromhex(merkle_root)
        else:
            merkle_root_bytes = merkle_root
        
        # Validate threat counts
        if len(threat_counts) != 4:
            raise ValueError("threat_counts must have exactly 4 elements")
        
        if sum(threat_counts) > batch_size:
            raise ValueError("Sum of threat counts exceeds batch size")
        
        # Build transaction
        function_call = self.contract.functions.storeMerkleRoot(
            merkle_root_bytes,
            batch_id,
            batch_size,
            threat_counts
        )
        
        tx = self._build_transaction(function_call)
        
        # Send transaction
        tx_hash = self._send_transaction(tx)
        
        result = {
            'tx_hash': tx_hash,
            'batch_id': batch_id,
            'merkle_root': '0x' + merkle_root_bytes.hex(),
            'batch_size': batch_size,
        }
        
        if wait_for_receipt:
            receipt = self._wait_for_receipt(tx_hash)
            result.update({
                'gas_used': receipt['gasUsed'],
                'block_number': receipt['blockNumber'],
                'status': receipt['status'],  # 1 = success, 0 = failed
            })
        
        return result
    
    def verify_threat(
        self,
        leaf: str,
        merkle_root: str,
        merkle_proof: List[str]
    ) -> bool:
        """
        Verify if a threat exists in a batch (read-only, no gas)
        
        Args:
            leaf: The threat hash (0x...)
            merkle_root: The merkle root hash (0x...)
            merkle_proof: List of sibling hashes in the proof path
        
        Returns:
            Boolean indicating if threat is valid
        """
        
        # Convert to bytes
        if isinstance(leaf, str) and leaf.startswith('0x'):
            leaf_bytes = bytes.fromhex(leaf[2:])
        else:
            leaf_bytes = bytes.fromhex(leaf) if isinstance(leaf, str) else leaf
        
        if isinstance(merkle_root, str) and merkle_root.startswith('0x'):
            root_bytes = bytes.fromhex(merkle_root[2:])
        else:
            root_bytes = bytes.fromhex(merkle_root) if isinstance(merkle_root, str) else merkle_root
        
        proof_bytes = []
        for p in merkle_proof:
            if isinstance(p, str) and p.startswith('0x'):
                proof_bytes.append(bytes.fromhex(p[2:]))
            else:
                proof_bytes.append(bytes.fromhex(p) if isinstance(p, str) else p)
        
        # Call contract
        is_valid = self.contract.functions.verifyThreat(
            leaf_bytes,
            root_bytes,
            proof_bytes
        ).call()
        
        logger.info(f"🔍 Threat verification: {is_valid}")
        
        return is_valid
    
    def get_batch(self, merkle_root: str) -> Dict[str, Any]:
        """Get batch details from blockchain"""
        
        if isinstance(merkle_root, str) and merkle_root.startswith('0x'):
            root_bytes = bytes.fromhex(merkle_root[2:])
        else:
            root_bytes = bytes.fromhex(merkle_root) if isinstance(merkle_root, str) else merkle_root
        
        data = self.contract.functions.getBatch(root_bytes).call()
        
        return {
            'merkle_root': '0x' + data[0].hex(),
            'batch_id': data[1],
            'batch_size': data[2],
            'threat_counts': {
                'deepfake': data[3][0],
                'phishing': data[3][1],
                'prompt_injection': data[3][2],
                'honeypot': data[3][3],
            },
            'timestamp': data[4],
            'submitted_by': data[5],
            'is_verified': data[7],
        }
    
    def get_threat_stats(self) -> Dict[str, int]:
        """Get overall threat statistics"""
        
        stats = self.contract.functions.getThreatStats().call()
        
        return {
            'total_batches': stats[0],
            'total_threats': stats[1],
            'deepfake_count': stats[2],
            'phishing_count': stats[3],
            'prompt_injection_count': stats[4],
            'honeypot_count': stats[5],
        }
    
    def report_dispute(
        self,
        merkle_root: str,
        leaf_index: int,
        reason: str,
        wait_for_receipt: bool = True
    ) -> Dict[str, Any]:
        """Report a false positive dispute"""
        
        if isinstance(merkle_root, str) and merkle_root.startswith('0x'):
            root_bytes = bytes.fromhex(merkle_root[2:])
        else:
            root_bytes = bytes.fromhex(merkle_root) if isinstance(merkle_root, str) else merkle_root
        
        function_call = self.contract.functions.reportDispute(
            root_bytes,
            leaf_index,
            reason
        )
        
        tx = self._build_transaction(function_call)
        tx_hash = self._send_transaction(tx)
        
        result = {'tx_hash': tx_hash}
        
        if wait_for_receipt:
            receipt = self._wait_for_receipt(tx_hash)
            result.update({
                'gas_used': receipt['gasUsed'],
                'block_number': receipt['blockNumber'],
            })
        
        return result
    
    def get_batch_count(self) -> int:
        """Get total number of batches"""
        
        count = self.contract.functions.getBatchCount().call()
        return count
    
    def batch_exists(self, merkle_root: str) -> bool:
        """Check if batch exists"""
        
        if isinstance(merkle_root, str) and merkle_root.startswith('0x'):
            root_bytes = bytes.fromhex(merkle_root[2:])
        else:
            root_bytes = bytes.fromhex(merkle_root) if isinstance(merkle_root, str) else merkle_root
        
        exists = self.contract.functions.batchExists(root_bytes).call()
        return exists
    
    def is_admin(self, address: str) -> bool:
        """Check if address is admin"""
        
        address = Web3.to_checksum_address(address)
        is_admin = self.contract.functions.admins(address).call()
        return is_admin
    
    def get_account_address(self) -> str:
        """Get current account address"""
        return self.account.address


# Example usage
if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    
    try:
        # Initialize service
        service = BlockchainService()
        
        # Get stats
        stats = service.get_threat_stats()
        print("Current stats:", stats)
        
        # Get batch count
        count = service.get_batch_count()
        print(f"Total batches: {count}")
        
    except Exception as e:
        logger.error(f"Error: {e}")
