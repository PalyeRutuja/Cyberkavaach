# CyberKavach - Intelligent Cyber Defense Platform

[![Node.js](https://img.shields.io/badge/Node.js-v20+-green)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python-3.10+-blue)](https://www.python.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16.1-black)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.104+-009688)](https://fastapi.tiangolo.com/)
[![Blockchain](https://img.shields.io/badge/Blockchain-Solidity-orange)](https://soliditylang.org/)

## 🛡️ Overview

**CyberKavach** is a comprehensive AI-powered cyber defense platform that detects, analyzes, and explains modern threat vectors. The platform leverages deep learning, explainable AI (XAI), and blockchain technology to provide multi-layered protection against sophisticated cyber attacks.

### Key Capabilities

- 🎬 **Deepfake Detection** - Identify AI-generated audio, video, and image deepfakes with 95%+ accuracy
- 📧 **Phishing Detection** - Classify malicious emails and SMS messages in real-time
- 🔗 **URL Phishing Detection** - Detect malicious URLs with feature extraction and ML classification
- 💉 **Prompt Injection Detection** - Prevent LLM prompt injection attacks
- 📊 **Explainable AI (XAI)** - Understand detection reasoning with SHAP visualizations
- ⛓️ **Blockchain Integration** - Immutable threat logging with Merkle tree proofs on Hoodi testnet
- 🤖 **Telegram Bot** - Real-time threat analysis via Telegram
- 📨 **Gmail Integration** - Direct integration with Gmail API for email analysis

---

## 📋 Table of Contents

- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Installation](#installation)
- [Configuration](#configuration)
- [Running the Application](#running-the-application)
- [API Documentation](#api-documentation)
- [Features](#features)
- [Blockchain Integration](#blockchain-integration)
- [Development](#development)
- [Troubleshooting](#troubleshooting)

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────┐
│         Frontend Application                         │
│  (Next.js 16 + React 19 + TypeScript + Tailwind)    │
│  - Dashboard                                         │
│  - Authentication (Firebase + NextAuth)              │
│  - Real-time threat analysis UI                      │
└─────────────────┬───────────────────────────────────┘
                  │ HTTP/WebSocket
┌─────────────────▼───────────────────────────────────┐
│         FastAPI Backend (Python 3.10+)               │
│  - Threat Detection Engines                          │
│  - Model Inference                                   │
│  - XAI Analysis                                      │
│  - Blockchain Service                                │
└─────────────────┬───────────────────────────────────┘
                  │
        ┌─────────┴──────────┐
        │                    │
┌───────▼────────┐   ┌──────▼─────────┐
│  PostgreSQL    │   │  Blockchain    │
│  Database      │   │  (Hoodi EVM)   │
│                │   │  Merkle Trees  │
└────────────────┘   └────────────────┘
```

---

## 🛠️ Tech Stack

### Frontend

- **Framework**: Next.js 16.1 with React 19.2
- **Language**: TypeScript 5.9
- **Styling**: Tailwind CSS 4 + Framer Motion animations
- **UI Components**: Shadcn/ui, Radix UI, Lucide Icons
- **Authentication**: Firebase 12.10 + NextAuth 4.24
- **Charts**: Recharts 3.8
- **Web3**: Ethers.js 6.16, OpenZeppelin Contracts 5.6
- **Wallet Integration**: MetaMask browser extension (via wallet-connect)

### Backend

- **Framework**: FastAPI 0.104 with Uvicorn
- **Language**: Python 3.10+
- **ML/DL**: PyTorch, TorchVision, Transformers, TIMM
- **Deepfake Detection**:
  - Image: `umm-maybe/AI-image-detector`
  - Video: `prithivMLmods/Deep-Fake-Detector-v2-Model`
  - Audio: `mo-thecreator/Deepfake-audio-detection`
- **XAI**: SHAP, XGBoost
- **Data Processing**: Pandas, NumPy, Scikit-Learn
- **Audio**: Librosa, SoundFile, SciPy
- **CV**: OpenCV, Pillow, Scikit-Image

### Blockchain

- **Smart Contracts**: Solidity 0.8.19
- **Development**: Hardhat 3.1
- **Web3 Integration**: Web3.py 6.x
- **Testnet**: Hoodi (EVM-compatible)
- **Libraries**: OpenZeppelin Contracts

### Database

- **Primary**: PostgreSQL
- **ORM**: SQLAlchemy
- **Models**: ThreatDetection, MerkleBatch, MerkleProof, BlockchainEvent

---

## 📂 Project Structure

```
indianext/
├── app/                              # Next.js Application
│   ├── api/                          # API Routes (Backend Endpoints)
│   │   ├── blockchain/               # Blockchain integration endpoints
│   │   ├── checkPrompt/              # Prompt injection detection
│   │   ├── classify/                 # Text classification
│   │   ├── deepfake/                 # Deepfake detection
│   │   │   ├── audio/               # Audio deepfake detection
│   │   │   ├── image/               # Image deepfake detection
│   │   │   └── video/               # Video deepfake detection
│   │   ├── gemini/                   # Google Gemini API integration
│   │   ├── gmail/                    # Gmail API integration
│   │   ├── mails-phishing/           # Email phishing detection
│   │   ├── prompt-injection/         # Prompt injection API
│   │   ├── telegram/                 # Telegram bot endpoints
│   │   ├── url-phishing/             # URL phishing detection
│   │   └── xai-insights/             # Explainable AI endpoints
│   ├── backend/                      # Python Backend Services
│   │   ├── api/                      # Core detection APIs
│   │   │   ├── analyze_api.py       # Main analysis endpoint
│   │   │   ├── blockchain_integration.py     # Blockchain REST API
│   │   │   ├── blockchain_service.py         # Web3 interactions
│   │   │   ├── merkle_builder.py             # Merkle tree construction
│   │   │   ├── classify_api.py      # Text classification
│   │   │   ├── deepfake.py          # Deepfake detection engine
│   │   │   ├── phishing_api.py      # Email phishing detection
│   │   │   ├── prompt_injection_api.py       # Prompt injection detection
│   │   │   ├── url_detection_api.py          # URL phishing detection
│   │   │   ├── login_signup.py      # Authentication utilities
│   │   │   ├── cyberkavach_xai.py   # XAI analysis module
│   │   │   └── main.py              # FastAPI app entry point
│   │   ├── dataset/                  # Training datasets
│   │   │   ├── Email-SMS/           # Phishing email/SMS samples
│   │   │   ├── Malicious-URL/       # URL phishing samples
│   │   │   └── Prompt-Injection/    # Prompt injection samples
│   │   ├── models/                   # Pre-trained model files
│   │   │   ├── Email-SMS/           # Phishing models
│   │   │   ├── Prompt-Injection/    # Prompt injection models
│   │   │   ├── URL-Detection/       # URL detection models
│   │   │   └── login-signup/        # Classification models
│   │   ├── training/                 # Model training notebooks
│   │   ├── requirements.txt          # Python dependencies
│   │   └── BLOCKCHAIN_README.md      # Blockchain documentation
│   ├── components/                   # React Components
│   │   ├── AIChatbot.tsx            # Chat interface
│   │   ├── header.tsx               # Page header
│   │   ├── themeProvider.tsx        # Theme management
│   │   └── themetoggler.tsx         # Dark/light mode toggle
│   ├── dashboard/                    # Dashboard Pages
│   │   ├── blockchain/              # Blockchain status view
│   │   ├── deepfake-detector/       # Deepfake analysis UI
│   │   ├── intrusion-intelligence/  # Threat analytics
│   │   ├── mails-phishing/          # Email analysis
│   │   ├── prompt-injection-detector/ # Prompt injection UI
│   │   ├── telegram-detection/      # Telegram analytics
│   │   └── url-phishing-detector/   # URL analysis
│   ├── login/                        # Login page
│   ├── signup/                       # Signup page
│   ├── testpage/                     # Testing utilities
│   ├── lib/                          # Utility libraries
│   │   ├── firebase.ts              # Firebase configuration
│   │   ├── decoy-session.ts         # Session management
│   │   └── utils.ts                 # Helper functions
│   ├── globals.css                  # Global styles
│   ├── layout.tsx                   # Root layout
│   ├── page.tsx                     # Home page
│   └── providers.tsx                # App providers
├── components/                       # Shared UI Components
│   ├── login-form.tsx               # Login form component
│   └── ui/                          # Shadcn UI components
│       ├── alert.tsx
│       ├── badge.tsx
│       ├── button.tsx
│       ├── card.tsx
│       ├── chart.tsx
│       ├── dialog.tsx
│       ├── field.tsx
│       ├── input.tsx
│       ├── label.tsx
│       ├── separator.tsx
│       └── table.tsx
├── hardhat/                          # Blockchain Development
│   ├── contracts/                    # Smart Contracts
│   │   └── CyberKavachMerkleRegistry.sol      # Main contract
│   ├── scripts/                      # Deployment scripts
│   │   ├── deploy.ts                # Contract deployment
│   │   └── submit_dummy_threats.ts  # Demo data submission
│   ├── hardhat.config.ts            # Hardhat configuration
│   └── package.json                 # Hardhat dependencies
├── cyberkavach-telegram-bot/         # Telegram Bot
│   └── bot.py                        # Telegram bot implementation
├── lib/                              # Root-level utilities
│   ├── firebase.ts                  # Firebase setup
│   └── utils.ts                     # General utilities
├── public/                           # Static assets
├── scripts/                          # Utility scripts
│   └── get-gmail-refresh-token.mjs  # Gmail OAuth setup
├── package.json                      # Frontend dependencies
├── tsconfig.json                     # TypeScript configuration
├── next.config.ts                    # Next.js configuration
├── tailwind.config.js                # Tailwind configuration
├── postcss.config.mjs                # PostCSS configuration
├── eslint.config.mjs                 # ESLint configuration
├── .env.local                        # Environment variables
└── README.md                         # This file
```

---

## 🚀 Installation

### Prerequisites

- **Node.js**: v20 or higher ([Download](https://nodejs.org/))
- **Python**: 3.10 or higher ([Download](https://www.python.org/))
- **PostgreSQL**: For database ([Installation Guide](https://www.postgresql.org/download/))
- **pnpm** or **npm**: Package manager for Node.js
- **.env.local**: Environment configuration file

### Frontend Setup

```bash
# Install Node.js dependencies
pnpm install
# or
npm install

# Build the frontend (optional)
pnpm build
```

### Backend Setup

```bash
# Navigate to backend directory
cd app/backend

# Create Python virtual environment
python -m venv venv

# Activate virtual environment
# On Windows:
venv\Scripts\activate
# On macOS/Linux:
source venv/bin/activate

# Install Python dependencies
pip install -r requirements.txt

# Optional: Install the heavy deepfake stack only when image/video/audio detection is needed
pip install -r requirements-deepfake-only.txt

# Optional: For blockchain features
pip install -r requirements-blockchain-only.txt
```

For lightweight deployment branches, `requirements.txt` is the base install and does not include the deepfake stack.
Deepfake can be re-enabled later by installing `requirements-deepfake-only.txt` and setting `ENABLE_DEEPFAKE=1`.

### Blockchain Setup

```bash
# Navigate to Hardhat directory
cd hardhat

# Install Hardhat dependencies
pnpm install

# Configure network settings in hardhat.config.ts
# Set RPC URL and private key in .env
```

### MetaMask Configuration

1. **Install MetaMask Browser Extension**
   - Visit [https://metamask.io](https://metamask.io)
   - Click "Download" and install for your browser (Chrome, Firefox, Edge, etc.)
   - Accept permissions and create/import wallet

2. **Add Hoodi Testnet to MetaMask**
   - Open MetaMask and click the network dropdown (top-left)
   - Click "Add a custom network"
   - Fill in the following details:
     ```
     Network Name: Hoodi Testnet
     New RPC URL: <your_hoodi_rpc_url>
     Chain ID: <your_hoodi_chain_id>
     Currency Symbol: HOOT
     Block Explorer URL: <your_block_explorer_url>
     ```
   - Click "Save"

3. **Get Test HOOT Tokens**
   - Visit the Hoodi faucet: `<your_faucet_url>`
   - Connect MetaMask wallet
   - Request test tokens

4. **Connect to CyberKavach**
   - On the blockchain dashboard, click "Connect Wallet"
   - MetaMask will prompt for signature/connection approval
   - Once connected, proceed with threat logging to blockchain

---

## ⚙️ Configuration

### Environment Variables (.env.local)

Create a `.env.local` file in the root directory with the following variables:

```env
# Frontend
NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_firebase_auth_domain
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_firebase_project_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_firebase_storage_bucket
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_firebase_messaging_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_firebase_app_id

# Backend URLs
BACKEND_URL=http://localhost:8000
ANALYZE_URL=http://localhost:8000/analyze

# API Keys
GOOGLE_API_KEY=your_google_api_key
GEMINI_API_KEY=your_gemini_api_key

# Gmail Integration
GMAIL_CLIENT_ID=your_gmail_client_id
GMAIL_CLIENT_SECRET=your_gmail_client_secret
GMAIL_REDIRECT_URI=http://localhost:3000/api/gmail/callback

# Telegram Bot
TOKEN=your_telegram_bot_token

# Blockchain & MetaMask
CONTRACT_ADDRESS=0x...
BLOCKCHAIN_RPC_URL=your_hoodi_rpc_url
PRIVATE_KEY=your_wallet_private_key
METAMASK_CHAIN_ID=your_hoodi_chain_id
METAMASK_NETWORK_NAME=Hoodi Testnet

# Database
DATABASE_URL=postgresql://user:password@localhost:5432/cyberkavach

# NextAuth
NEXTAUTH_SECRET=your_nextauth_secret
NEXTAUTH_URL=http://localhost:3000
```

---

## ▶️ Running the Application

### Development Mode

#### Terminal 1: Frontend

```bash
# From project root
pnpm dev
# or
npm run dev

# Frontend runs on http://localhost:3000
```

#### Terminal 2: Backend

```bash
# From project root
cd app/backend
source venv/bin/activate  # On Windows: venv\Scripts\activate
uvicorn api.main:app --reload

# Backend runs on http://localhost:8000
```

For lightweight deployments:

```env
ENABLE_DEEPFAKE=0
```

That keeps phishing, prompt injection, URL detection, login/signup classification, Telegram analysis, XAI, and blockchain-related services available without loading the deepfake models.

#### Terminal 3: Telegram Bot (Optional)

```bash
# From project root
cd cyberkavach-telegram-bot
python bot.py
```

### Production Build

```bash
# Build frontend
pnpm build

# Start production server
pnpm start

# Frontend runs on http://localhost:3000
```

---

## 📡 API Documentation

### Deepfake Detection

#### Image Deepfake Detection

```
POST /api/deepfake/image
Content-Type: multipart/form-data

Parameters:
  - file: Image file (JPEG, PNG)

Response:
  {
    "is_deepfake": boolean,
    "confidence": number (0-1),
    "label": "REAL" | "FAKE",
    "processing_time_ms": number
  }
```

#### Video Deepfake Detection

```
POST /api/deepfake/video
Content-Type: multipart/form-data

Parameters:
  - file: Video file (MP4, AVI)
  - confidence_threshold: number (default: 0.6)

Response:
  {
    "is_deepfake": boolean,
    "confidence": number (0-100),
    "fake_frames": number,
    "total_frames": number,
    "frame_confidences": [number],
    "processing_time_ms": number
  }
```

#### Audio Deepfake Detection

```
POST /api/deepfake/audio
Content-Type: multipart/form-data

Parameters:
  - file: Audio file (WAV, MP3)

Response:
  {
    "is_deepfake": boolean,
    "confidence": number (0-1),
    "label": "REAL" | "SPOOF",
    "processing_time_ms": number
  }
```

### Phishing Detection

#### Email/SMS Phishing Classification

```
POST /api/mails-phishing/predict
Content-Type: application/json

Body:
  {
    "message": "string"
  }

Response:
  {
    "is_phishing": boolean,
    "confidence": number (0-1),
    "category": "string",
    "reason": "string"
  }
```

### URL Phishing Detection

#### Malicious URL Detection

```
POST /api/url-phishing/predict
Content-Type: application/json

Body:
  {
    "url": "string"
  }

Response:
  {
    "is_malicious": boolean,
    "confidence": number (0-1),
    "risk_level": "LOW" | "MEDIUM" | "HIGH",
    "features": {}
  }
```

### Prompt Injection Detection

#### LLM Prompt Injection Detection

```
POST /api/prompt-injection
Content-Type: application/json

Body:
  {
    "prompt": "string"
  }

Response:
  {
    "is_injection": boolean,
    "confidence": number (0-1),
    "attack_type": "string",
    "recommendation": "string"
  }
```

### Analyze Endpoint

#### Unified Threat Analysis

```
POST /api/analyze
Content-Type: application/json

Body:
  {
    "message": "string",
    "source": "email" | "sms" | "telegram" | "web"
  }

Response:
  {
    "risk_score": number (0-100),
    "category": "string",
    "threats_detected": [{threat_type, confidence}],
    "recommendation": "string",
    "xai_insights": {}
  }
```

### Blockchain Endpoints

#### Store Threat Detection on Blockchain

```
POST /api/blockchain/detect/deepfake
POST /api/blockchain/detect/phishing
POST /api/blockchain/detect/prompt-injection

Body:
  {
    "detection_data": {...}
  }

Response:
  {
    "batch_id": "string",
    "status": "pending" | "confirmed",
    "transaction_hash": "string",
    "merkle_root": "string"
  }
```

#### Query Batch Status

```
GET /api/blockchain/batch/{batch_id}

Response:
  {
    "batch_id": "string",
    "threat_count": number,
    "merkle_root": "string",
    "transaction_hash": "string",
    "timestamp": "string",
    "status": "pending" | "confirmed"
  }
```

#### Get Blockchain Statistics

```
GET /api/blockchain/stats

Response:
  {
    "total_batches": number,
    "total_threats": number,
    "active_threats": number,
    "last_batch_timestamp": "string"
  }
```

### XAI Insights

#### Explainable AI Analysis

```
POST /api/xai-insights
Content-Type: application/json

Body:
  {
    "detection_result": {...},
    "feature_importance": true
  }

Response:
  {
    "interpretation": "string",
    "feature_importance": [{feature, importance, impact}],
    "decision_path": "string",
    "confidence_breakdown": {}
  }
```

---

## ✨ Features

### 1. Deepfake Detection Engine

- **Image Analysis**: Detects AI-generated images with `umm-maybe/AI-image-detector` model
- **Video Analysis**: Frame-by-frame deepfake detection using XceptionNet architecture (95.93% FF++ accuracy)
- **Audio Analysis**: Deepfake voice detection with audio feature extraction
- **Batch Processing**: Efficient multi-frame processing with GPU acceleration

### 2. Phishing & Malicious Content Detection

- **Email Classification**: SVM-based phishing email detection with TF-IDF vectorization
- **URL Analysis**: Feature extraction and ML classification for malicious URLs
- **SMS Detection**: Text messaging threat detection integrated with email models
- **Real-time Analysis**: Sub-second inference on threat content

### 3. Prompt Injection Detection

- **LLM Attack Prevention**: Identifies prompt injection patterns in user inputs
- **Attack Classification**: Categorizes injection types (jailbreak, data extraction, etc.)
- **Recommendation Engine**: Provides security guidance for suspicious inputs

### 4. Explainable AI (XAI)

- **SHAP Integration**: Feature importance visualization using SHAP values
- **Decision Explainability**: Understand why a detection was flagged
- **Feature Analysis**: Detailed breakdown of contributing factors
- **Interactive Reports**: Visual representations of model decisions

### 5. Blockchain-Based Threat Logging

- **Merkle Tree Architecture**: Efficient batching of 100 threats per batch
- **Immutable Records**: Threat detections logged on Hoodi EVM-compatible chain
- **Dispute Resolution**: On-chain mechanism for false positive claims
- **Gas Optimization**: Merkle proofs reduce on-chain storage requirements
- **Proof Verification**: Off-chain and on-chain proof validation

### 6. Telegram Bot Integration

- **Real-time Chat**: Send messages to analyze for threats
- **Instant Reports**: Receive risk scores and threat categorizations
- **Command Interface**: `/start`, `/help`, `/analyze` commands
- **Multi-user Support**: Support for multiple Telegram users

### 7. Gmail API Integration

- **Email Sync**: Fetch emails directly from Gmail inbox
- **Batch Analysis**: Analyze multiple emails simultaneously
- **Label Management**: Organize analyzed emails with custom labels
- **Attachment Scanning**: Analyze email attachments for threats

### 8. Dashboard Analytics

- **Real-time Metrics**: Live threat detection statistics
- **Historical Trends**: Visualization of threat patterns over time
- **Risk Assessment**: Per-user and system-wide risk scoring
- **Blockchain Status**: View deployed batches and proof verification

---

## ⛓️ Blockchain Integration

### Architecture

```
Threat Detections
       ↓
   [100 threats]
       ↓
  Merkle Tree
  Construction
       ↓
  Merkle Root
  Generated
       ↓
  Smart Contract
  store_merkle_root()
       ↓
  Hoodi Testnet
  Transaction
       ↓
  Immutable
  On-Chain Log
```

### Smart Contract Features

**CyberKavachMerkleRegistry.sol** (464 lines)

#### Functions

- `storeMerkleRoot(bytes32 root, uint256 batchId, ...)` - Deploy batch to blockchain
- `verifyThreat(bytes32[] proof, bytes32 leaf, uint256 batchId)` - Verify threat on-chain
- `getBatch(uint256 batchId)` - Query batch details
- `getThreatStats()` - Retrieve threat statistics
- `reportDispute(uint256 batchId, uint256 threatIndex)` - File false positive claim

#### Security Features

- OpenZeppelin Ownable pattern for access control
- Pausable mechanism for emergency stops
- Event logging for all operations
- Natspec documentation

### Merkle Tree Specifications

- **Leaf Hashing**: Keccak256(threatData)
- **Node Hashing**: Keccak256(sort(leftChild, rightChild))
- **Tree Construction**: Bottom-up build from leaves
- **Proof Format**: Array indices from leaf to root
- **Verification**: Solidity-compatible hash ordering

### Deployment

```bash
# Deploy to Hoodi testnet
cd hardhat
pnpm hardhat run scripts/deploy.ts --network hoodi

# Submit demo data
pnpm hardhat run scripts/submit_dummy_threats.ts --network hoodi
```

### Gas Analytics

- **Per-Batch**: ~45K gas (100 threats)
- **Per-Threat**: ~450 gas average
- **Storage**: Single 32-byte root + metadata
- **Verification**: ~5K gas per proof validation

### MetaMask Integration Details

#### Frontend Web3 Connection

The frontend uses `ethers.js` to connect with MetaMask:

```typescript
// Example: Connect MetaMask wallet
const provider = new ethers.BrowserSigner(window.ethereum);
const signer = await provider.getSigner();
const address = await signer.getAddress();

// Submit threat to blockchain
const contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, signer);
const tx = await contract.storeMerkleRoot(root, batchId, [...]);
await tx.wait(); // Wait for confirmation
```

#### Backend Integration

The Python backend uses `Web3.py` to interact with the contract:

```python
# Backend blockchain service
from web3 import Web3

w3 = Web3(Web3.HTTPProvider(RPC_URL))
account = w3.eth.account.from_key(PRIVATE_KEY)
contract = w3.eth.contract(address=CONTRACT_ADDRESS, abi=CONTRACT_ABI)

# Submit batch to blockchain
tx_hash = contract.functions.storeMerkleRoot(
    merkle_root, batch_id, batch_timestamp
).transact({'from': account.address})
```

#### Transaction Flow

1. User connects MetaMask wallet on frontend
2. Threat detected and processed by FastAPI backend
3. Batch reaches 100 threats threshold
4. Merkle tree built with proofs
5. Flask/FastAPI sends `storeMerkleRoot` transaction
6. MetaMask may prompt for signature (if frontend signing)
7. Transaction submitted to Hoodi testnet
8. Contract emits `BatchStored` event
9. Event listener updates dashboard with confirmation
10. User can verify threats on Hoodi block explorer

---

## 👨‍💻 Development

### Running Tests

#### Backend Tests

```bash
cd app/backend
python -m pytest api/test_blockchain_integration.py -v

# Run specific test
python -m pytest api/test_blockchain_integration.py::TestMerkleTree -v
```

#### Frontend Tests

```bash
# ESLint
pnpm lint

# Optional: Add Jest tests
# pnpm test
```

### Adding New Detection Models

1. **Train a new model** or download a pre-trained one
2. **Save to** `app/backend/models/{category}/{model_name}.pkl`
3. **Create API route** in `app/backend/api/{feature}_api.py`
4. **Add endpoint** in `app/api/{feature}/route.ts`
5. **Update main.py** service registry

### Database Migrations

```bash
# Using SQLAlchemy Alembic
cd app/backend
alembic init alembic
alembic revision --autogenerate -m "Initial migration"
alembic upgrade head
```

---

## 🔧 Troubleshooting

### Backend Won't Start

```bash
# Check Python version
python --version  # Should be 3.10+

# Verify dependencies installed
pip list | grep fastapi

# Clear cache and reinstall
pip cache purge
pip install -r requirements.txt --force-reinstall

# Check port 8000 is available
lsof -i :8000  # macOS/Linux
netstat -ano | findstr :8000  # Windows
```

### Model Loading Errors

```bash
# Ensure model files exist
ls app/backend/models/

# Download models manually if needed
python -c "from transformers import pipeline; pipeline('image-classification', model='MODEL_NAME')"

# Check GPU availability
python -c "import torch; print(torch.cuda.is_available())"
```

### Blockchain & MetaMask Connection Issues

```bash
# Verify RPC URL and network
# Update in hardhat.config.ts and .env.local

# Check contract deployment
cd hardhat
pnpm hardhat run scripts/deploy.ts --network hoodi

# Verify contract address in env
grep CONTRACT_ADDRESS .env.local
```

#### MetaMask Connection Not Working

```bash
# 1. Verify MetaMask is installed and unlocked
# Check browser console for errors

# 2. Ensure you're on the correct network
# MetaMask network dropdown should show "Hoodi Testnet"

# 3. Clear browser cache and extension data
# MetaMask Settings > Advanced > Clear Activity and Nonce Data

# 4. Reload the page and try connecting again
# Browser console should show: "MetaMask connected"

# 5. Check contract address matches
echo $CONTRACT_ADDRESS  # Ensure this value is set

# 6. Verify you have test HOOT tokens in MetaMask
# MetaMask should show balance > 0 for HOOT
```

### PostgreSQL Connection Failed

```bash
# Check PostgreSQL is running
psql --version

# Verify DATABASE_URL format
# postgresql://username:password@localhost:5432/cyberkavach

# Test connection
psql -U username -d cyberkavach -h localhost
```

### CORS Errors

```bash
# Backend CORS is configured in app/backend/api/main.py
# Update CORS origins if needed:
# allow_origins=["http://localhost:3000", "your-frontend-url"]
```

---

## 📚 Additional Documentation

- [Blockchain README](./app/backend/BLOCKCHAIN_README.md) - Detailed blockchain setup and API
- [Blockchain Quick Reference](./BLOCKCHAIN_QUICK_REF.md) - Quick lookup for blockchain components
- [Implementation Summary](./IMPLEMENTATION_SUMMARY.md) - Complete feature breakdown

---

## 🤝 Contributing

1. Create a feature branch: `git checkout -b feature/new-detection`
2. Commit your changes: `git commit -am 'Add new detection feature'`
3. Push to branch: `git push origin feature/new-detection`
4. Submit a pull request

---

## 📄 License

CyberKavach is licensed under the MIT License. See LICENSE file for details.

---

## 📞 Support

For issues, questions, or feature requests:

1. Check existing documentation in `BLOCKCHAIN_README.md` and `IMPLEMENTATION_SUMMARY.md`
2. Review the Troubleshooting section above
3. Check model health endpoints: `GET /api/deepfake/health`, `GET /api/url-phishing/health`

---

## 🎯 Roadmap

- [ ] Multi-language support for phishing detection
- [ ] Real-time threat feed from external sources
- [ ] Advanced ML model ensembling
- [ ] IPFS integration for decentralized model storage
- [ ] Mobile app (iOS/Android)
- [ ] Enhanced XAI dashboard with interactive features
- [ ] Automated incident response triggers
- [ ] Third-party API integrations (BreacdDirectory, HaveIBeenPwned)

---

**Version**: 1.0.0 | **Last Updated**: March 2026

## 🔗 Tech Stack Docs
- [Next.js Documentation](https://nextjs.org/docs)
- [FastAPI Documentation](https://fastapi.tiangolo.com/)
- [Solidity Documentation](https://docs.soliditylang.org/)
- [Hardhat Documentation](https://hardhat.org/)
- [PyTorch Documentation](https://pytorch.org/docs/)
