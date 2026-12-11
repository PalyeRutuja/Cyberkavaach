// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title MerkleRootStorage
 * @notice Stores Merkle roots for threat verification
 */
contract MerkleRootStorage {
    bytes32 public merkleRoot;
    address public owner;
    
    event MerkleRootUpdated(bytes32 indexed merkleRoot, uint256 timestamp);
    
    modifier onlyOwner() {
        require(msg.sender == owner, "Not authorized");
        _;
    }
    
    constructor() {
        owner = msg.sender;
    }
    
    /**
     * @notice Store a new Merkle root
     * @param _merkleRoot The new Merkle root to store
     */
    function storeMerkleRoot(bytes32 _merkleRoot) external onlyOwner {
        merkleRoot = _merkleRoot;
        emit MerkleRootUpdated(_merkleRoot, block.timestamp);
    }
    
    /**
     * @notice Get the current Merkle root
     * @return The current Merkle root
     */
    function getMerkleRoot() external view returns (bytes32) {
        return merkleRoot;
    }
    
    /**
     * @notice Transfer ownership
     * @param newOwner The new owner address
     */
    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "Invalid address");
        owner = newOwner;
    }
}
