from __future__ import annotations

import re
from contextlib import asynccontextmanager
from pathlib import Path

import joblib
import numpy as np
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from cyberkavach_xai import ChameleonXAI, StaticLabelEncoder, TextInferenceAdapter
except ModuleNotFoundError:
    from app.backend.api.cyberkavach_xai import ChameleonXAI, StaticLabelEncoder, TextInferenceAdapter


BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "models" / "Email-SMS" / "phishing_svm_model.pkl"
VECTORIZER_PATH = BASE_DIR / "models" / "Email-SMS" / "phishing_vectorizer.pkl"


class PredictionRequest(BaseModel):
    text: str = Field(..., min_length=1, description="Email or SMS text to classify")


class BatchPredictionRequest(BaseModel):
    texts: list[str] = Field(..., description="Texts to classify")


class PredictionResult(BaseModel):
    label: str
    is_phishing: bool
    raw_prediction: int
    decision_score: float | None = None
    confidence_estimate: float | None = None
    cleaned_text: str
    xai_explanation: dict | None = None


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    vectorizer_loaded: bool
    xai_loaded: bool
    model_path: str
    vectorizer_path: str
    error: str | None = None


artifacts: dict[str, object] = {
    "model": None,
    "vectorizer": None,
    "xai": None,
    "loaded": False,
    "error": None,
}


def clean_text(text: str) -> str:
    text = str(text).lower()
    text = re.sub(r"http\S+", " url ", text)
    text = re.sub(r"\d+", " number ", text)
    text = re.sub(r"[^a-z ]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def estimate_confidence(score: float) -> float:
    # LinearSVC does not expose calibrated probabilities by default.
    return round(float(1.0 / (1.0 + np.exp(-abs(score)))), 4)


def get_decision_score(model, features) -> float | None:
    if not hasattr(model, "decision_function"):
        return None

    raw_score = model.decision_function(features)
    flattened = np.ravel(raw_score)
    if flattened.size == 0:
        return None
    return float(flattened[0])


def predict_text(text: str) -> PredictionResult:
    if not artifacts["loaded"]:
        raise HTTPException(
            status_code=503,
            detail={
                "message": "Phishing detection model is not available.",
                "error": artifacts["error"],
            },
        )

    cleaned = clean_text(text)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Text is empty after preprocessing.")

    vectorizer = artifacts["vectorizer"]
    model = artifacts["model"]
    features = vectorizer.transform([cleaned])
    raw_prediction = int(model.predict(features)[0])
    decision_score = get_decision_score(model, features)
    is_phishing = raw_prediction == 1
    xai = artifacts.get("xai")
    explanation = xai.explain(cleaned) if xai else None

    return PredictionResult(
        label="phishing" if is_phishing else "legitimate",
        is_phishing=is_phishing,
        raw_prediction=raw_prediction,
        decision_score=round(decision_score, 4) if decision_score is not None else None,
        confidence_estimate=estimate_confidence(decision_score) if decision_score is not None else None,
        cleaned_text=cleaned,
        xai_explanation=explanation,
    )


def serialize_result(result: PredictionResult) -> dict:
    if hasattr(result, "model_dump"):
        return result.model_dump()
    return result.dict()


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        artifacts["model"] = joblib.load(MODEL_PATH)
        artifacts["vectorizer"] = joblib.load(VECTORIZER_PATH)
        artifacts["xai"] = ChameleonXAI(
            TextInferenceAdapter(artifacts["vectorizer"], artifacts["model"]),
            StaticLabelEncoder(["legitimate", "phishing"]),
        )
        artifacts["loaded"] = True
        artifacts["error"] = None
    except Exception as exc:
        artifacts["model"] = None
        artifacts["vectorizer"] = None
        artifacts["xai"] = None
        artifacts["loaded"] = False
        artifacts["error"] = f"{type(exc).__name__}: {exc}"
    yield


app = FastAPI(
    title="Email and SMS Phishing Detection API",
    description="FastAPI service backed by the saved TF-IDF vectorizer and LinearSVC model from phishing.ipynb.",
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


@app.get("/")
def home():
    return {
        "service": "Email and SMS Phishing Detection API",
        "model_type": "TF-IDF + LinearSVC",
        "artifacts": {
            "model": str(MODEL_PATH),
            "vectorizer": str(VECTORIZER_PATH),
        },
        "endpoints": {
            "GET /health": "Check whether the model artifacts are loaded",
            "POST /predict": "Classify a single email or SMS payload with XAI",
            "POST /predict-batch": "Classify multiple email or SMS payloads with XAI",
        },
    }


@app.get("/health", response_model=HealthResponse)
def health():
    return HealthResponse(
        status="active" if artifacts["loaded"] else "degraded",
        model_loaded=artifacts["model"] is not None,
        vectorizer_loaded=artifacts["vectorizer"] is not None,
        xai_loaded=artifacts["xai"] is not None,
        model_path=str(MODEL_PATH),
        vectorizer_path=str(VECTORIZER_PATH),
        error=artifacts["error"],
    )


@app.post("/predict")
def predict(request: PredictionRequest):
    result = predict_text(request.text)
    return {
        "input_text": request.text,
        "result": serialize_result(result),
    }


@app.post("/predict-batch")
def predict_batch(request: BatchPredictionRequest):
    if not request.texts:
        raise HTTPException(status_code=400, detail="At least one text is required.")
    if len(request.texts) > 100:
        raise HTTPException(status_code=400, detail="Batch size cannot exceed 100 texts.")

    results = []
    for text in request.texts:
        try:
            results.append(
                {
                    "input_text": text,
                    "result": serialize_result(predict_text(text)),
                }
            )
        except HTTPException as exc:
            results.append(
                {
                    "input_text": text,
                    "error": exc.detail,
                }
            )

    return {
        "total": len(request.texts),
        "results": results,
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
