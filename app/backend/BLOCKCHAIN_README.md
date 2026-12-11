## CyberKavach Blockchain Integration

Complete blockchain-based threat logging system using Merkle trees for efficient batching on the Hoodi testnet.

### Architecture Overview

```
┌─────────────────────────────────────────────────────┐
│         THREAT DETECTIONS (Deepfake/Phishing)      │
└──────────────────┬──────────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────────┐
│    FastAPI Endpoints (blockchain_integration.py)    │
│  /detect/deepfake, /detect/phishing, /verify       │
└──────────────────┬──────────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────────┐
│       Database (PostgreSQL)                         │
│  - ThreatDetection (pending detections)            │
│  - MerkleBatch (deployed batches)                  │
│  - MerkleProof (verification proofs)               │
└──────────────────┬──────────────────────────────────┘
                   │
        [Batch Collector - 100 Threats]
                   │
┌──────────────────▼──────────────────────────────────┐
│      Merkle Tree Builder (merkle_builder.py)        │
│  Build complete tree + generate proofs              │
└──────────────────┬──────────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────────┐
│    Blockchain Service (blockchain_service.py)       │
│  Web3.py interaction with smart contract            │
└──────────────────┬──────────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────────┐
│   Hoodi Testnet (EVM-compatible)                    │
│  CyberKavachMerkleRegistry Smart Contract           │
└─────────────────────────────────────────────────────┘
```

### Setup Instructions

#### 1. Install Dependencies

```bash
# Python dependencies for blockchain
pip install web3 eth-account python-dotenv sqlalchemy psycopg2-binary

# Go to Hardhat directory and install Node dependencies
cd hardhat
npm install
cd ..
```

#### 2. Configure Environment

Create `.env` file in project root:

```
# Blockchain
HOODI_RPC_URL=https://hoodi-testnet-rpc.example.com
ETHERSCAN_API_KEY=your_etherscan_api_key
PRIVATE_KEY=0x...your_private_key...

# Database
DATABASE_URL=postgresql://user:password@localhost/cyberkavach

# Contract (populated after deployment)
CONTRACT_ADDRESS=0x...
```

#### 3. Deploy Smart Contract

```bash
# Test contract locally on Hardhat
cd hardhat
npx hardhat compile
npx hardhat test

# Or deploy to Hoodi testnet
ETHERSCAN_API_KEY=xxx npx hardhat run scripts/deploy.ts --network hoodi
```

Copy the deployed contract address to `.env` as `CONTRACT_ADDRESS`.

#### 4. Initialize Database

```bash
# Create PostgreSQL database
createdb cyberkavach
psql cyberkavach < app/backend/database/schema.sql
```

#### 5. Run Demo

Test the system locally:

```bash
cd app/backend/api
python scenario_demo.py
```

This will:
- Simulate 10 threat detections
- Build a merkle tree
- Verify proofs
- Show gas cost analysis
- Demonstrate blockchain deployment

#### 6. Run Tests

```bash
cd app/backend/api
pytest test_blockchain_integration.py -v
```

### API Endpoints

#### Detect Deepfake

```http
POST /api/blockchain/detect/deepfake
Content-Type: multipart/form-data

file: @threat.jpg
```

Response:
```json
{
  "detection_id": "uuid-123",
  "threat_type": "deepfake",
  "confidence": 0.95,
  "batched": false,
  "batch_id": null,
  "merkle_root": null
}
```

#### Detect Phishing

```http
POST /api/blockchain/detect/phishing
Content-Type: application/x-www-form-urlencoded

url=https://malicious-site.com
```

Response:
```json
{
  "detection_id": "uuid-456",
  "threat_type": "phishing",
  "confidence": 0.87,
  "batched": true,
  "batch_id": "batch-phishing-1700000000",
  "merkle_root": "0xabc123..."
}
```

#### Get Batch Status

```http
GET /api/blockchain/batch/batch-phishing-1700000000
```

Response:
```json
{
  "batch_id": "batch-phishing-1700000000",
  "status": "deployed",
  "threat_count": 100,
  "merkle_root": "0xabc123...",
  "tx_hash": "0x123def...",
  "deployed_at": "2024-01-15T10:30:00Z"
}
```

#### Verify Threat

```http
POST /api/blockchain/verify
Content-Type: application/json

{
  "threat_hash": "0x456...",
  "leaf_index": 42,
  "batch_id": "batch-phishing-1700000000"
}
```

Response:
```json
{
  "threat_verified": true,
  "batch_id": "batch-phishing-1700000000",
  "merkle_root": "0xabc123...",
  "proof_path": ["0x111...", "0x222...", "0x333..."],
  "tx_hash": "0x123def..."
}
```

#### Get Statistics

```http
GET /api/blockchain/stats
```

Response:
```json
{
  "on_chain": {
    "total_batches": 42,
    "total_threats": 4200,
    "deepfake_count": 1500,
    "phishing_count": 1800,
    "prompt_injection_count": 700,
    "honeypot_count": 200
  },
  "database": {
    "total_detections": 4500,
    "total_batches": 42,
    "pending_detections": 45
  }
}
```

### How It Works

#### 1. Detection Phase
- Image/URL/Text received by FastAPI endpoint
- Analyzed by detection model (deepfake/phishing/injection)
- If threat detected: stored in ThreatDetection table
- If safe: discarded (no blockchain transaction)

#### 2. Batching Phase
- System monitors pending detections
- When 100 detections accumulated: trigger batch processing
- Batch collector runs in background (FastAPI BackgroundTasks)

#### 3. Merkle Tree Building
- Each threat → leaf hash: `keccak256(threat_type + confidence + timestamp)`
- MerkleTree class builds binary tree bottom-up
- Hash pairs sorted for consistency with Solidity
- Odd-length levels duplicated (last leaf copied)
- Result: merkle root + individual proofs for each leaf

#### 4. Blockchain Deployment
- Call `storeMerkleRoot()` on smart contract
- Parameters: merkle root, batch ID, batch size, threat counts
- Blockchain stores root on-chain (1 transaction for 100 threats = 99% gas savings)
- Transaction hash recorded in database

#### 5. Verification Phase
- User calls `/verify` endpoint with threat hash + batch ID
- System retrieves proof path from database
- Calls `verifyThreat()` on smart contract (read-only, no gas)
- Contract reconstructs root using proof path
- If matches stored root: threat verified as recorded

### Gas Cost Analysis

**Without Merkle Batching:**
- 100 threats = 100 transactions
- Per transaction: ~21,000 (tx) + 80,000 (storage) = 101,000 gas
- Total: 10,100,000 gas

**With Merkle Batching:**
- 100 threats = 1 transaction
- Per transaction: ~21,000 (tx) + 150,000 (root storage) = 171,000 gas
- Total: 171,000 gas

**Savings: 99% gas reduction** (10,100,000 vs 171,000 gas)

### Files Structure

```
app/backend/api/
├── deepfake.py                      # Detection model
├── blockchain_service.py            # Web3 interaction (300+ lines)
├── merkle_builder.py                # Merkle tree construction (400+ lines)
├── blockchain_integration.py        # FastAPI endpoints (500+ lines)
├── database/
│   ├── models.py                    # SQLAlchemy models
│   ├── __init__.py
│   └── schema.sql
├── test_blockchain_integration.py   # Comprehensive tests
└── scenario_demo.py                 # Local demo

hardhat/
├── package.json                     # Node dependencies
├── hardhat.config.ts                # Hardhat config
├── contracts/
│   └── CyberKavachMerkleRegistry.sol # Smart contract
├── scripts/
│   └── deploy.ts                    # Deployment script
└── .env.example                     # Environment template
```

### Smart Contract Reference

#### Key Functions

```solidity
// Deploy a batch of threats
function storeMerkleRoot(
    bytes32 merkleRoot,
    string calldata batchId,
    uint256 batchSize,
    uint32[4] calldata threatCounts
) external onlyAdmin

// Verify threat exists in batch
function verifyThreat(
    bytes32 leaf,
    uint256 leafIndex,
    bytes32[] calldata proof
) external view returns (bool)

// Get threat statistics
function getThreatStats() external view returns (ThreatStats memory)

// Report false positive dispute
function reportDispute(
    string calldata batchId,
    uint256 leafIndex
) external
```

#### Events

```solidity
event MerkleRootStored(bytes32 indexed merkleRoot, uint256 timestamp);
event ThreatVerified(bytes32 indexed leaf, bool verified);
event DisputeReported(uint256 indexed leafIndex, address indexed reporter);
```

### Testing

#### Run All Tests
```bash
cd app/backend/api
pytest test_blockchain_integration.py -v
```

#### Test Coverage
- **Merkle Tree Tests:** Creation, proof generation, verification
- **Integration Tests:** Detection → tree → blockchain flow
- **Edge Cases:** Empty tree, single leaf, odd numbers
- **Large Batch:** 100-threat processing

#### Run Demo Scenario
```bash
python scenario_demo.py
```

Shows complete flow with 6 scenarios.

### Deployment to Hoodi

#### Step 1: Configure RPC
Add to `.env`:
```
HOODI_RPC_URL=https://your-hoodi-rpc-url
```

#### Step 2: Deploy Contract
```bash
cd hardhat
npx hardhat run scripts/deploy.ts --network hoodi
```

This outputs the contract address. Copy to `.env`:
```
CONTRACT_ADDRESS=0x... (from deployment output)
```

#### Step 3: Start Python Backend
```bash
from app.backend.api.blockchain_integration import init_blockchain_service

init_blockchain_service(
    contract_address="0x...",
    rpc_url="https://hoodi-rpc...",
    private_key="0x..."
)

# Start FastAPI
uvicorn app.backend.api.main:app --reload
```

#### Step 4: Verify on Etherscan
```
https://hoodi-etherscan.example.com/address/0x...
```

### Troubleshooting

#### Contract Not Deploying
- Check private key format (should start with 0x)
- Verify RPC URL is correct
- Ensure account has balance for gas

#### Proof Verification Failing
- Verify leaf hash computation matches contract
- Check proof path order (should be bottom-up)
- Ensure merkle root matches stored value

#### Database Connection Issues
- Verify PostgreSQL is running
- Check DATABASE_URL in .env
- Run migrations: `python -m alembic upgrade head`

### Next Steps

1. **Frontend Integration**
   - Create React components to display detected threats
   - Show batch status and verification results
   - Display merkle proof visualization

2. **Monitoring**
   - Setup Etherscan alerts for new batches
   - Create dashboard for threat statistics
   - Log all blockchain events

3. **Optimization**
   - Implement Redis for transaction pooling
   - Add batch scheduling (e.g., deploy every 10 minutes)
   - Optimize proof storage compression

### References

- [Merkle Trees](https://en.wikipedia.org/wiki/Merkle_tree)
- [OpenZeppelin MerkleProof](https://docs.openzeppelin.com/contracts/4.x/utilities#merkle_trees)
- [Hoodi Documentation](https://hoodi.io)
- [Web3.py Documentation](https://web3py.readthedocs.io/)
- [Hardhat Documentation](https://hardhat.org/docs)

### Support

For issues or questions:
1. Check scenario_demo.py for working examples
2. Review test_blockchain_integration.py for test cases
3. Check SQL schema in database/schema.sql
4. Review hardhat/contracts/CyberKavachMerkleRegistry.sol for contract logic
