"""
FastAPI endpoints for blockchain integration
Handles threat detection batching and merkle tree deployment
"""

import logging
import asyncio
from datetime import datetime
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, HTTPException, File, UploadFile, Form, BackgroundTasks
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .deepfake import detect_deepfakes, detect_phishing, detect_prompt_injection
from .merkle_builder import MerkleTreeBuilder, MerkleTree
from .blockchain_service import BlockchainService
from .database import (
    ThreatDetection,
    MerkleBatch,
    MerkleProof,
    BlockchainEvent,
    get_db
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/blockchain", tags=["blockchain"])

# Initialize blockchain service
blockchain_service = None


def init_blockchain_service(
    contract_address: str,
    rpc_url: str,
    private_key: str
):
    """Initialize blockchain service (call at startup)"""
    
    global blockchain_service
    blockchain_service = BlockchainService(
        contract_address=contract_address,
        rpc_url=rpc_url,
        private_key=private_key
    )
    logger.info("✅ Blockchain service initialized")


class DetectionRequest(BaseModel):
    """Model for detection request"""
    
    threat_type: str  # deepfake, phishing, prompt_injection, honeypot
    source: str  # url, image, text, etc
    confidence: float
    detection_data: Dict[str, Any]


class DetectionResponse(BaseModel):
    """Model for detection response"""
    
    detection_id: str
    threat_type: str
    confidence: float
    batched: bool
    batch_id: Optional[str] = None
    merkle_root: Optional[str] = None


class BatchStatusResponse(BaseModel):
    """Model for batch status"""
    
    batch_id: str
    status: str  # pending, deployed, verified
    threat_count: int
    merkle_root: Optional[str]
    tx_hash: Optional[str]
    deployed_at: Optional[datetime]


class VerificationRequest(BaseModel):
    """Request to verify a threat on blockchain"""
    
    threat_hash: str
    leaf_index: int
    batch_id: str


class VerificationResponse(BaseModel):
    """Response from threat verification"""
    
    threat_verified: bool
    batch_id: str
    merkle_root: str
    proof_path: List[str]
    tx_hash: Optional[str]


# ============================================================================
# DETECTION ENDPOINTS
# ============================================================================

@router.post("/detect/deepfake", response_model=DetectionResponse)
async def detect_deepfake_threat(
    file: UploadFile = File(...),
    background_tasks: BackgroundTasks = None,
    db: Session = None
) -> DetectionResponse:
    """
    Detect deepfakes and queue for blockchain batching
    
    Args:
        file: Image or video file
        background_tasks: Background task scheduler
        db: Database session
    
    Returns:
        Detection response with batch status
    """
    
    if not blockchain_service:
        raise HTTPException(status_code=500, detail="Blockchain service not initialized")
    
    try:
        # Analyze image/video
        logger.info(f"Analyzing {file.filename} for deepfakes")
        
        contents = await file.read()
        is_deepfake, confidence = detect_deepfakes(contents)
        
        if not is_deepfake:
            logger.info(f"✅ Real content - confidence: {confidence:.2f}")
            return DetectionResponse(
                detection_id="none",
                threat_type="deepfake",
                confidence=confidence,
                batched=False
            )
        
        # Deepfake detected - create blockchain entry
        logger.warning(f"⚠️  Deepfake detected - confidence: {confidence:.2f}")
        
        # Create detection record
        detection = ThreatDetection(
            threat_type="deepfake",
            source="upload",
            confidence=confidence,
            detection_data={
                "filename": file.filename,
                "size": len(contents),
                "timestamp": datetime.utcnow().isoformat()
            },
            pending_batch=True
        )
        
        db.add(detection)
        db.commit()
        
        logger.info(f"Detection stored: {detection.detection_id}")
        
        # Check if we have 100 pending detections
        pending_count = db.query(ThreatDetection).filter(
            ThreatDetection.pending_batch == True,
            ThreatDetection.threat_type == "deepfake"
        ).count()
        
        batch_id = None
        merkle_root = None
        
        if pending_count >= 100:
            # Build and deploy batch
            logger.info(f"🔄 Batch ready! Processing {pending_count} detections")
            
            # Run batch processing in background
            if background_tasks:
                background_tasks.add_task(
                    _process_batch,
                    threat_type="deepfake",
                    db=db
                )
        
        return DetectionResponse(
            detection_id=str(detection.detection_id),
            threat_type="deepfake",
            confidence=confidence,
            batched=pending_count >= 100,
            batch_id=batch_id,
            merkle_root=merkle_root
        )
    
    except Exception as e:
        logger.error(f"❌ Detection error: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/detect/phishing", response_model=DetectionResponse)
async def detect_phishing_threat(
    url: str = Form(...),
    background_tasks: BackgroundTasks = None,
    db: Session = None
) -> DetectionResponse:
    """Detect phishing URLs and queue for blockchain batching"""
    
    if not blockchain_service:
        raise HTTPException(status_code=500, detail="Blockchain service not initialized")
    
    try:
        logger.info(f"Analyzing URL: {url}")
        
        is_phishing, confidence = detect_phishing(url)
        
        if not is_phishing:
            logger.info(f"✅ Safe URL - confidence: {confidence:.2f}")
            return DetectionResponse(
                detection_id="none",
                threat_type="phishing",
                confidence=confidence,
                batched=False
            )
        
        logger.warning(f"⚠️  Phishing URL detected: {url}")
        
        # Store detection
        detection = ThreatDetection(
            threat_type="phishing",
            source="url",
            confidence=confidence,
            detection_data={"url": url, "timestamp": datetime.utcnow().isoformat()},
            pending_batch=True
        )
        
        db.add(detection)
        db.commit()
        
        # Check batch status
        pending_count = db.query(ThreatDetection).filter(
            ThreatDetection.pending_batch == True,
            ThreatDetection.threat_type == "phishing"
        ).count()
        
        if pending_count >= 100 and background_tasks:
            background_tasks.add_task(_process_batch, threat_type="phishing", db=db)
        
        return DetectionResponse(
            detection_id=str(detection.detection_id),
            threat_type="phishing",
            confidence=confidence,
            batched=pending_count >= 100
        )
    
    except Exception as e:
        logger.error(f"❌ Phishing detection error: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/detect/prompt-injection", response_model=DetectionResponse)
async def detect_injection_threat(
    text: str = Form(...),
    background_tasks: BackgroundTasks = None,
    db: Session = None
) -> DetectionResponse:
    """Detect prompt injections and queue for blockchain batching"""
    
    if not blockchain_service:
        raise HTTPException(status_code=500, detail="Blockchain service not initialized")
    
    try:
        logger.info(f"Analyzing text for prompt injection")
        
        is_injection, confidence = detect_prompt_injection(text)
        
        if not is_injection:
            logger.info(f"✅ Safe text - confidence: {confidence:.2f}")
            return DetectionResponse(
                detection_id="none",
                threat_type="prompt_injection",
                confidence=confidence,
                batched=False
            )
        
        logger.warning(f"⚠️  Prompt injection detected")
        
        detection = ThreatDetection(
            threat_type="prompt_injection",
            source="text",
            confidence=confidence,
            detection_data={"text_preview": text[:100], "timestamp": datetime.utcnow().isoformat()},
            pending_batch=True
        )
        
        db.add(detection)
        db.commit()
        
        pending_count = db.query(ThreatDetection).filter(
            ThreatDetection.pending_batch == True,
            ThreatDetection.threat_type == "prompt_injection"
        ).count()
        
        if pending_count >= 100 and background_tasks:
            background_tasks.add_task(_process_batch, threat_type="prompt_injection", db=db)
        
        return DetectionResponse(
            detection_id=str(detection.detection_id),
            threat_type="prompt_injection",
            confidence=confidence,
            batched=pending_count >= 100
        )
    
    except Exception as e:
        logger.error(f"❌ Injection detection error: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# BATCH ENDPOINT
# ============================================================================

@router.get("/batch/{batch_id}", response_model=BatchStatusResponse)
async def get_batch_status(
    batch_id: str,
    db: Session = None
) -> BatchStatusResponse:
    """Get status of a merkle batch"""
    
    batch = db.query(MerkleBatch).filter(MerkleBatch.batch_id == batch_id).first()
    
    if not batch:
        raise HTTPException(status_code=404, detail=f"Batch {batch_id} not found")
    
    return BatchStatusResponse(
        batch_id=batch.batch_id,
        status=batch.status,
        threat_count=batch.threat_count,
        merkle_root=batch.merkle_root,
        tx_hash=batch.tx_hash,
        deployed_at=batch.deployed_at
    )


# ============================================================================
# VERIFICATION ENDPOINT
# ============================================================================

@router.post("/verify", response_model=VerificationResponse)
async def verify_threat(
    request: VerificationRequest,
    db: Session = None
) -> VerificationResponse:
    """
    Verify a threat exists on blockchain
    
    Args:
        request: Verification request with threat hash, index, batch_id
        db: Database session
    
    Returns:
        Verification result with proof path
    """
    
    if not blockchain_service:
        raise HTTPException(status_code=500, detail="Blockchain service not initialized")
    
    try:
        logger.info(f"Verifying threat {request.threat_hash} in batch {request.batch_id}")
        
        # Get batch from database
        batch = db.query(MerkleBatch).filter(
            MerkleBatch.batch_id == request.batch_id
        ).first()
        
        if not batch:
            raise HTTPException(status_code=404, detail=f"Batch {request.batch_id} not found")
        
        # Get proof from database
        proof_record = db.query(MerkleProof).filter(
            MerkleProof.batch_id == request.batch_id,
            MerkleProof.leaf_index == request.leaf_index
        ).first()
        
        if not proof_record:
            raise HTTPException(status_code=404, detail="Proof not found")
        
        # Verify on blockchain
        is_verified = blockchain_service.verify_threat(
            leaf=request.threat_hash,
            leaf_index=request.leaf_index,
            merkle_proof=proof_record.proof_path,
            merkle_root=batch.merkle_root
        )
        
        logger.info(f"Verification result: {is_verified}")
        
        return VerificationResponse(
            threat_verified=is_verified,
            batch_id=request.batch_id,
            merkle_root=batch.merkle_root,
            proof_path=proof_record.proof_path,
            tx_hash=batch.tx_hash
        )
    
    except Exception as e:
        logger.error(f"❌ Verification error: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# BACKGROUND TASKS
# ============================================================================

async def _process_batch(threat_type: str, db: Session):
    """
    Process a batch of pending detections
    
    1. Fetch 100 pending detections
    2. Build merkle tree
    3. Deploy to blockchain
    4. Store proofs in database
    """
    
    try:
        logger.info(f"🔄 Processing batch for threat type: {threat_type}")
        
        # Get pending detections
        detections = db.query(ThreatDetection).filter(
            ThreatDetection.threat_type == threat_type,
            ThreatDetection.pending_batch == True
        ).limit(100).all()
        
        if len(detections) < 100:
            logger.info(f"Not enough detections ({len(detections)}), waiting...")
            return
        
        logger.info(f"Processing {len(detections)} detections")
        
        # Build leaf hashes
        leaf_hashes = []
        for detection in detections:
            # Create consistent hash from detection data
            hash_input = f"{detection.threat_type}:{detection.detection_data}:{detection.timestamp}"
            leaf_hash = MerkleTree.create_leaf_hash(hash_input)
            leaf_hashes.append(leaf_hash)
        
        # Build merkle tree
        logger.info("Building merkle tree...")
        builder = MerkleTreeBuilder()
        tree_result = builder.build_from_hashes(leaf_hashes)
        
        merkle_root = tree_result['merkle_root']
        logger.info(f"✅ Merkle root: {merkle_root}")
        
        # Deploy to blockchain
        logger.info("📤 Deploying to blockchain...")
        
        batch_id = f"batch-{threat_type}-{datetime.utcnow().timestamp()}"
        threat_counts = {
            "deepfake": sum(1 for d in detections if d.threat_type == "deepfake"),
            "phishing": sum(1 for d in detections if d.threat_type == "phishing"),
            "prompt_injection": sum(1 for d in detections if d.threat_type == "prompt_injection"),
            "honeypot": 0
        }
        
        tx_info = blockchain_service.store_merkle_root(
            merkle_root=merkle_root,
            batch_id=batch_id,
            batch_size=len(detections),
            threat_counts=list(threat_counts.values())
        )
        
        logger.info(f"✅ Deployed - TX: {tx_info['transaction_hash']}")
        logger.info(f"Gas used: {tx_info['gas_used']}")
        
        # Store batch in database
        batch = MerkleBatch(
            batch_id=batch_id,
            threat_type=threat_type,
            threat_count=len(detections),
            merkle_root=merkle_root,
            tx_hash=tx_info['transaction_hash'],
            status="deployed",
            deployed_at=datetime.utcnow()
        )
        db.add(batch)
        db.commit()
        
        # Store proofs
        logger.info("Storing proofs in database...")
        for i, detection in enumerate(detections):
            proof_record = MerkleProof(
                batch_id=batch_id,
                leaf_index=i,
                leaf_hash=leaf_hashes[i],
                proof_path=tree_result['proofs'][i]['proof_path']
            )
            db.add(proof_record)
        
        db.commit()
        
        # Mark detections as processed
        for detection in detections:
            detection.pending_batch = False
            detection.batch_id = batch_id
        
        db.commit()
        
        # Log blockchain event
        event = BlockchainEvent(
            event_type="batch_deployed",
            tx_hash=tx_info['transaction_hash'],
            batch_id=batch_id,
            details={
                "threat_count": len(detections),
                "merkle_root": merkle_root,
                "threat_type": threat_type
            }
        )
        db.add(event)
        db.commit()
        
        logger.info(f"✅ Batch processing complete!")
        
    except Exception as e:
        logger.error(f"❌ Batch processing error: {str(e)}", exc_info=True)
        raise


# ============================================================================
# STATS ENDPOINT
# ============================================================================

@router.get("/stats")
async def get_blockchain_stats(db: Session = None) -> Dict[str, Any]:
    """Get blockchain statistics"""
    
    if not blockchain_service:
        raise HTTPException(status_code=500, detail="Blockchain service not initialized")
    
    try:
        # Get on-chain stats
        on_chain_stats = blockchain_service.get_threat_stats()
        
        # Get database stats
        total_detections = db.query(ThreatDetection).count()
        total_batches = db.query(MerkleBatch).count()
        pending_detections = db.query(ThreatDetection).filter(
            ThreatDetection.pending_batch == True
        ).count()
        
        return {
            "on_chain": on_chain_stats,
            "database": {
                "total_detections": total_detections,
                "total_batches": total_batches,
                "pending_detections": pending_detections
            }
        }
    
    except Exception as e:
        logger.error(f"❌ Stats error: {str(e)}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))
