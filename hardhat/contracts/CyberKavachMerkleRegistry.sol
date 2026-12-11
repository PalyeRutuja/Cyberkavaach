// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title CyberKavachMerkleRegistry
 * @dev Registry for storing merkle roots of threat batches
 * Allows verification of individual threats within batches
 */
contract CyberKavachMerkleRegistry is Ownable {
    
    // ============ Data Structures ============
    
    struct BatchData {
        bytes32 merkleRoot;
        string batchId;
        uint256 batchSize;
        uint256[] threatCounts; // [deepfake, phishing, prompt_injection, honeypot]
        uint256 timestamp;
        address submittedBy;
        uint256 gasUsed;
        bool isVerified;
    }
    
    struct ThreatStats {
        uint256 totalBatches;
        uint256 totalThreats;
        uint256 deepfakeCount;
        uint256 phishingCount;
        uint256 promptInjectionCount;
        uint256 honeypotCount;
    }
    
    struct DisputeRecord {
        bytes32 merkleRoot;
        uint256 leafIndex;
        address reporter;
        uint256 timestamp;
        string reason;
        bool resolved;
    }
    
    // ============ State Variables ============
    
    // Mapping to store batch data by merkle root
    mapping(bytes32 => BatchData) public batches;
    
    // Array to keep track of all merkle roots (for iteration)
    bytes32[] public merkleRoots;
    
    // Total threats counter
    uint256 public totalThreats;
    
    // Threat type counters
    uint256 public totalDeepfakes;
    uint256 public totalPhishing;
    uint256 public totalPromptInjections;
    uint256 public totalHoneypots;
    
    // Dispute tracking
    mapping(bytes32 => DisputeRecord[]) public disputes;
    
    // Admin addresses (can submit batches)
    mapping(address => bool) public admins;
    
    // Pause state
    bool public paused;
    
    // ============ Events ============
    
    event MerkleRootStored(
        bytes32 indexed merkleRoot,
        string batchId,
        uint256 batchSize,
        uint256 timestamp,
        address indexed submittedBy
    );
    
    event ThreatVerified(
        bytes32 indexed merkleRoot,
        bytes32 indexed leaf,
        bool isValid,
        uint256 timestamp
    );
    
    event DisputeReported(
        bytes32 indexed merkleRoot,
        uint256 leafIndex,
        address indexed reporter,
        string reason,
        uint256 timestamp
    );
    
    event AdminAdded(address indexed admin);
    event AdminRemoved(address indexed admin);
    event ContractPaused(bool paused);
    
    // ============ Modifiers ============
    
    modifier onlyAdmin() {
        require(admins[msg.sender] || msg.sender == owner(), "Only admin can call this");
        _;
    }
    
    modifier whenNotPaused() {
        require(!paused, "Contract is paused");
        _;
    }
    
    // ============ Constructor ============
    
    constructor() {
        admins[msg.sender] = true;
    }
    
    // ============ Admin Functions ============
    
    /**
     * @dev Add new admin
     */
    function addAdmin(address _admin) external onlyOwner {
        require(_admin != address(0), "Invalid address");
        require(!admins[_admin], "Already admin");
        admins[_admin] = true;
        emit AdminAdded(_admin);
    }
    
    /**
     * @dev Remove admin
     */
    function removeAdmin(address _admin) external onlyOwner {
        require(admins[_admin], "Not admin");
        admins[_admin] = false;
        emit AdminRemoved(_admin);
    }
    
    /**
     * @dev Pause/resume contract
     */
    function setPaused(bool _paused) external onlyOwner {
        paused = _paused;
        emit ContractPaused(_paused);
    }
    
    // ============ Core Functions ============
    
    /**
     * @dev Store a new merkle root batch
     * @param _merkleRoot The merkle root hash
     * @param _batchId Unique batch identifier
     * @param _batchSize Number of threats in batch
     * @param _threatCounts Array of threat counts by type
     */
    function storeMerkleRoot(
        bytes32 _merkleRoot,
        string calldata _batchId,
        uint256 _batchSize,
        uint256[] calldata _threatCounts
    ) external onlyAdmin whenNotPaused {
        require(_merkleRoot != bytes32(0), "Invalid merkle root");
        require(_batchSize > 0, "Batch size must be > 0");
        require(_threatCounts.length == 4, "Must have 4 threat types");
        require(batches[_merkleRoot].timestamp == 0, "Root already exists");
        
        // Calculate total threats from counts
        uint256 totalCount = _threatCounts[0] + _threatCounts[1] + _threatCounts[2] + _threatCounts[3];
        require(totalCount <= _batchSize, "Threat counts exceed batch size");
        
        // Store batch data
        batches[_merkleRoot] = BatchData({
            merkleRoot: _merkleRoot,
            batchId: _batchId,
            batchSize: _batchSize,
            threatCounts: _threatCounts,
            timestamp: block.timestamp,
            submittedBy: msg.sender,
            gasUsed: gasleft(),
            isVerified: true
        });
        
        merkleRoots.push(_merkleRoot);
        
        // Update counters
        totalThreats += totalCount;
        totalDeepfakes += _threatCounts[0];
        totalPhishing += _threatCounts[1];
        totalPromptInjections += _threatCounts[2];
        totalHoneypots += _threatCounts[3];
        
        emit MerkleRootStored(
            _merkleRoot,
            _batchId,
            _batchSize,
            block.timestamp,
            msg.sender
        );
    }
    
    /**
     * @dev Verify if a threat (leaf) exists in a batch (merkle tree)
     * @param _leaf The threat hash (leaf of the tree)
     * @param _merkleRoot The root being verified against
     * @param _merkleProof Array of sibling hashes for verification
     * @return Boolean indicating if threat is valid
     */
    function verifyThreat(
        bytes32 _leaf,
        bytes32 _merkleRoot,
        bytes32[] calldata _merkleProof
    ) external returns (bool) {
        require(batches[_merkleRoot].timestamp != 0, "Root not found");
        require(_leaf != bytes32(0), "Invalid leaf");
        
        bool isValid = MerkleProof.verify(_merkleProof, _merkleRoot, _leaf);
        
        emit ThreatVerified(_merkleRoot, _leaf, isValid, block.timestamp);
        
        return isValid;
    }
    
    /**
     * @dev Get batch details
     */
    function getBatch(bytes32 _merkleRoot) external view returns (BatchData memory) {
        require(batches[_merkleRoot].timestamp != 0, "Batch not found");
        return batches[_merkleRoot];
    }
    
    /**
     * @dev Get all batches with pagination
     */
    function getAllBatches(uint256 _offset, uint256 _limit) 
        external 
        view 
        returns (BatchData[] memory) 
    {
        require(_offset < merkleRoots.length, "Offset out of bounds");
        
        uint256 limit = _limit;
        if (_offset + limit > merkleRoots.length) {
            limit = merkleRoots.length - _offset;
        }
        
        BatchData[] memory result = new BatchData[](limit);
        
        for (uint256 i = 0; i < limit; i++) {
            result[i] = batches[merkleRoots[_offset + i]];
        }
        
        return result;
    }
    
    /**
     * @dev Get threat statistics
     */
    function getThreatStats() external view returns (ThreatStats memory) {
        return ThreatStats({
            totalBatches: merkleRoots.length,
            totalThreats: totalThreats,
            deepfakeCount: totalDeepfakes,
            phishingCount: totalPhishing,
            promptInjectionCount: totalPromptInjections,
            honeypotCount: totalHoneypots
        });
    }
    
    /**
     * @dev Report a false positive dispute
     */
    function reportDispute(
        bytes32 _merkleRoot,
        uint256 _leafIndex,
        string calldata _reason
    ) external returns (uint256) {
        require(batches[_merkleRoot].timestamp != 0, "Root not found");
        require(_leafIndex < batches[_merkleRoot].batchSize, "Invalid leaf index");
        
        DisputeRecord memory dispute = DisputeRecord({
            merkleRoot: _merkleRoot,
            leafIndex: _leafIndex,
            reporter: msg.sender,
            timestamp: block.timestamp,
            reason: _reason,
            resolved: false
        });
        
        disputes[_merkleRoot].push(dispute);
        
        emit DisputeReported(_merkleRoot, _leafIndex, msg.sender, _reason, block.timestamp);
        
        return disputes[_merkleRoot].length - 1;
    }
    
    /**
     * @dev Get disputes for a batch
     */
    function getDisputes(bytes32 _merkleRoot) 
        external 
        view 
        returns (DisputeRecord[] memory) 
    {
        return disputes[_merkleRoot];
    }
    
    /**
     * @dev Get total number of batches
     */
    function getBatchCount() external view returns (uint256) {
        return merkleRoots.length;
    }
    
    /**
     * @dev Check if merkle root exists
     */
    function batchExists(bytes32 _merkleRoot) external view returns (bool) {
        return batches[_merkleRoot].timestamp != 0;
    }
}
