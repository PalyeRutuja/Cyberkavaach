from __future__ import annotations

import re
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - handled gracefully at runtime
    load_dotenv = None  # type: ignore[assignment]

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "models" / "Email-SMS" / "phishing_svm_model.pkl"
VECTORIZER_PATH = BASE_DIR / "models" / "Email-SMS" / "phishing_vectorizer.pkl"

if load_dotenv is not None:
    env_path = BASE_DIR.parent.parent / ".env.local"
    if env_path.exists():
        load_dotenv(env_path)

URL_REGEX = re.compile(r"(https?://[^\s]+|www\.[^\s]+)", re.IGNORECASE)
SHORTENER_DOMAINS = {
    "bit.ly",
    "t.co",
    "tinyurl.com",
    "goo.gl",
    "ow.ly",
    "is.gd",
    "buff.ly",
    "rebrand.ly",
    "cutt.ly",
    "tiny.cc",
}
SUSPICIOUS_TLDS = {".zip", ".xyz", ".top", ".click", ".link", ".mom", ".quest", ".country", ".gq"}

SUSPICIOUS_KEYWORDS = [
    "urgent",
    "immediate",
    "verify",
    "account",
    "password",
    "otp",
    "bank",
    "upi",
    "kyc",
    "refund",
    "prize",
    "lottery",
    "winner",
    "click",
    "login",
    "suspend",
    "security alert",
    "transaction",
    "payment",
    "chargeback",
    "gift card",
    "invoice",
    "free",
    "claim",
    "congratulations",
    "reset",
    "pin",
    "limited time",
    "verification",
    "update",
    "support",
    "credential",
    "credentials",
    "identity",
    "private data",
    "personal data",
    "service interruption",
    "invoice",
    "outstanding invoice",
    "pay now",
    "failed login",
    "restore access",
]

CATEGORY_KEYWORDS = {
    "lottery": ["lottery", "winner", "prize", "jackpot", "congratulations"],
    "bank fraud": [
        "bank",
        "upi",
        "account",
        "otp",
        "pin",
        "kyc",
        "transaction",
        "payment",
        "invoice",
        "identity",
        "password",
        "credentials",
    ],
}

HEURISTIC_PATTERNS = {
    "credential_request": [
        "provide all your private data",
        "share your credentials",
        "enter your otp",
        "enter your password",
        "verify your identity",
        "update your kyc",
        "share your pin",
    ],
    "urgency_pressure": [
        "immediate payment required",
        "avoid service interruption",
        "action required",
        "urgent action required",
        "today to avoid",
        "restore access",
    ],
    "prize_lure": [
        "won",
        "winner",
        "lottery",
        "claim your prize",
        "free reward",
    ],
    "link_lure": [
        "click on this link",
        "click link now",
        "verify now",
        "login now",
        "click now",
    ],
    "invoice_payment": [
        "outstanding invoice",
        "unpaid invoice",
        "complete payment",
        "payment required",
    ],
}

PHISHING_DECISION_THRESHOLD = 0.35

artifacts: dict[str, Any] = {
    "model": None,
    "vectorizer": None,
    "loaded": False,
    "error": None,
}

in_memory_store: list[dict[str, Any]] = []


class AnalyzeRequest(BaseModel):
    message: str = Field(..., min_length=1, description="Message text to analyze")
    source: str = Field("dashboard", description="Source of the message: telegram or dashboard")


class AnalyzeResponse(BaseModel):
    message: str
    is_scam: bool
    risk_score: int
    category: str
    confidence: float
    recommendation: str
    detected_links: list[str]
    suspicious_keywords: list[str]
    link_flags: dict[str, list[str]]
    source: str
    created_at: str


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    vectorizer_loaded: bool
    error: str | None = None


def clean_text(text: str) -> str:
    text = str(text).lower()
    text = re.sub(r"http\S+", " url ", text)
    text = re.sub(r"\d+", " number ", text)
    text = re.sub(r"[^a-z ]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def estimate_confidence(score: float) -> float:
    return float(1.0 / (1.0 + np.exp(-abs(score))))


def get_decision_score(model, features) -> float | None:
    if not hasattr(model, "decision_function"):
        return None
    raw_score = model.decision_function(features)
    flattened = np.ravel(raw_score)
    if flattened.size == 0:
        return None
    return float(flattened[0])


def extract_links(text: str) -> list[str]:
    links = [match.group(0).strip(").,]") for match in URL_REGEX.finditer(text)]
    return list(dict.fromkeys(links))


def classify_links(links: list[str]) -> dict[str, list[str]]:
    link_flags: dict[str, list[str]] = {}
    for link in links:
        normalized = link if link.startswith(("http://", "https://")) else f"https://{link}"
        parsed = urlparse(normalized)
        host = (parsed.netloc or "").lower()
        flags = []

        if normalized.startswith("http://"):
            flags.append("non_https")
        if re.match(r"^\d{1,3}(\.\d{1,3}){3}$", host):
            flags.append("ip_address")
        if any(host == domain or host.endswith(f".{domain}") for domain in SHORTENER_DOMAINS):
            flags.append("shortener")
        if any(host.endswith(tld) for tld in SUSPICIOUS_TLDS):
            flags.append("suspicious_tld")
        if len(normalized) > 75:
            flags.append("long_url")

        if flags:
            link_flags[link] = flags
    return link_flags


def detect_keywords(text: str) -> list[str]:
    lowered = text.lower()
    return sorted({keyword for keyword in SUSPICIOUS_KEYWORDS if keyword in lowered})


def detect_heuristics(text: str) -> list[str]:
    lowered = text.lower()
    matched: set[str] = set()
    for label, patterns in HEURISTIC_PATTERNS.items():
        if any(pattern in lowered for pattern in patterns):
            matched.add(label)
    return sorted(matched)


def derive_category(text: str, is_phishing: bool) -> str:
    lowered = text.lower()
    for category, keywords in CATEGORY_KEYWORDS.items():
        if any(keyword in lowered for keyword in keywords):
            return category
    return "phishing" if is_phishing else "legitimate"


def compute_risk_score(
    is_phishing: bool,
    confidence: float,
    keyword_hits: int,
    heuristic_hits: int,
    link_flags: dict[str, list[str]],
) -> int:
    base = (28 + confidence * 42) if is_phishing else confidence * 10
    keyword_boost = min(28, keyword_hits * 4)
    heuristic_boost = min(30, heuristic_hits * 9)
    link_boost = 0
    for flags in link_flags.values():
        if "shortener" in flags:
            link_boost += 12
        if "non_https" in flags:
            link_boost += 8
        if "ip_address" in flags:
            link_boost += 15
        if "suspicious_tld" in flags:
            link_boost += 8
        if "long_url" in flags:
            link_boost += 4
    link_boost = min(25, link_boost)

    if not is_phishing and keyword_hits == 0 and heuristic_hits == 0 and not link_flags:
        return int(round(min(base, 12)))

    score = int(round(base + keyword_boost + heuristic_boost + link_boost))
    return max(0, min(100, score))


def recommendation_for_score(score: int) -> str:
    if score >= 75:
        return "High risk. Do not click links or share credentials. Report the message."
    if score >= 45:
        return "Medium risk. Verify the sender via official channels before acting."
    return "Low risk. Still stay cautious and avoid sharing sensitive information."


def normalize_source(source: str) -> str:
    value = (source or "dashboard").strip().lower()
    if value not in {"telegram", "dashboard", "gmail"}:
        return "dashboard"
    return value


def save_record(record: dict[str, Any]):
    record_copy = dict(record)
    in_memory_store.append(record_copy)


def serialize_record(record: dict[str, Any]) -> dict[str, Any]:
    serialized = dict(record)
    if "_id" in serialized:
        serialized["_id"] = str(serialized["_id"])
    created = serialized.get("created_at")
    if isinstance(created, datetime):
        serialized["created_at"] = created.replace(tzinfo=timezone.utc).isoformat()
    return serialized


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        artifacts["model"] = joblib.load(MODEL_PATH)
        artifacts["vectorizer"] = joblib.load(VECTORIZER_PATH)
        artifacts["loaded"] = True
        artifacts["error"] = None
    except Exception as exc:
        artifacts["model"] = None
        artifacts["vectorizer"] = None
        artifacts["loaded"] = False
        artifacts["error"] = f"{type(exc).__name__}: {exc}"
    yield


app = FastAPI(
    title="Phishing Analyzer API",
    description="Unified analyzer for phishing messages with persistence and heuristics.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", response_model=HealthResponse)
def home():
    return HealthResponse(
        status="active" if artifacts["loaded"] else "degraded",
        model_loaded=artifacts["model"] is not None,
        vectorizer_loaded=artifacts["vectorizer"] is not None,
        error=artifacts["error"],
    )


@app.post("/", response_model=AnalyzeResponse)
def analyze(request: AnalyzeRequest):
    if not artifacts["loaded"]:
        raise HTTPException(
            status_code=503,
            detail={
                "message": "Phishing detection model is not available.",
                "error": artifacts["error"],
            },
        )

    if not request.message.strip():
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    cleaned = clean_text(request.message)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Message is empty after preprocessing.")

    vectorizer = artifacts["vectorizer"]
    model = artifacts["model"]
    features = vectorizer.transform([cleaned])
    raw_prediction = int(model.predict(features)[0])
    decision_score = get_decision_score(model, features)
    detected_links = extract_links(request.message)
    link_flags = classify_links(detected_links)
    suspicious_keywords = detect_keywords(request.message)
    heuristic_signals = detect_heuristics(request.message)
    suspicious_keywords = sorted(set(suspicious_keywords + heuristic_signals))
    has_supporting_evidence = bool(suspicious_keywords or link_flags)

    is_phishing = raw_prediction == 1
    if decision_score is not None and decision_score < PHISHING_DECISION_THRESHOLD and not has_supporting_evidence:
        is_phishing = False

    confidence = estimate_confidence(decision_score) if decision_score is not None else 0.5

    category = derive_category(request.message, is_phishing)
    risk_score = compute_risk_score(
        is_phishing,
        confidence,
        len(suspicious_keywords),
        len(heuristic_signals),
        link_flags,
    )
    is_scam = risk_score >= 55 or (is_phishing and has_supporting_evidence)
    recommendation = recommendation_for_score(risk_score)

    created_at = datetime.now(timezone.utc)
    response = AnalyzeResponse(
        message=request.message,
        is_scam=is_scam,
        risk_score=risk_score,
        category=category,
        confidence=round(confidence * 100, 2),
        recommendation=recommendation,
        detected_links=detected_links,
        suspicious_keywords=suspicious_keywords,
        link_flags=link_flags,
        source=normalize_source(request.source),
        created_at=created_at.isoformat(),
    )

    record = response.model_dump() if hasattr(response, "model_dump") else response.dict()
    record["created_at"] = created_at
    save_record(record)

    return response


@app.get("/recent")
def recent(limit: int = Query(10, ge=1, le=50)):
    items: list[dict[str, Any]] = []
    items = [
        serialize_record(doc)
        for doc in sorted(in_memory_store, key=lambda d: d["created_at"], reverse=True)[:limit]
    ]

    return {"items": items}
