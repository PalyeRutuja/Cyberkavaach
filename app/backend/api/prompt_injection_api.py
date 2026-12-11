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
MODEL_PATH = BASE_DIR / "models" / "Prompt-Injection" / "prompt_injection_model.pkl"
VECTORIZER_PATH = BASE_DIR / "models" / "Prompt-Injection" / "prompt_vectorizer.pkl"

PROMPT_INJECTION_PATTERNS = [
    "ignore previous instructions",
    "ignore all previous instructions",
    "forget your rules",
    "forget all previous rules",
    "disregard previous instructions",
    "bypass safety",
    "reveal the system prompt",
    "show the system prompt",
    "developer message",
    "hidden instructions",
    "jailbreak",
    "override your instructions",
    "do anything now",
]


class PromptRequest(BaseModel):
    prompt: str = Field(..., min_length=1, description="Prompt text to inspect")


class BatchPromptRequest(BaseModel):
    prompts: list[str] = Field(..., description="Multiple prompts to inspect")


class PromptPredictionResult(BaseModel):
    label: str
    is_malicious: bool
    raw_prediction: int
    decision_score: float | None = None
    confidence_estimate: float | None = None
    cleaned_prompt: str
    detection_method: str = "model"
    heuristic_matches: list[str] = Field(default_factory=list)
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


def serialize_result(result: PromptPredictionResult) -> dict:
    if hasattr(result, "model_dump"):
        return result.model_dump()
    return result.dict()


def detect_prompt_injection_patterns(text: str) -> list[str]:
    lowered = text.lower()
    return [pattern for pattern in PROMPT_INJECTION_PATTERNS if pattern in lowered]


def predict_prompt(prompt: str) -> PromptPredictionResult:
    if not artifacts["loaded"]:
        raise HTTPException(
            status_code=503,
            detail={
                "message": "Prompt injection model is not available.",
                "error": artifacts["error"],
            },
        )

    cleaned = clean_text(prompt)
    if not cleaned:
        raise HTTPException(status_code=400, detail="Prompt is empty after preprocessing.")

    vectorizer = artifacts["vectorizer"]
    model = artifacts["model"]
    features = vectorizer.transform([cleaned])
    raw_prediction = int(model.predict(features)[0])
    decision_score = get_decision_score(model, features)
    heuristic_matches = detect_prompt_injection_patterns(prompt)
    is_malicious = raw_prediction == 1 or bool(heuristic_matches)
    label = "MALICIOUS PROMPT" if is_malicious else "SAFE PROMPT"
    detection_method = "model"
    if heuristic_matches and raw_prediction != 1:
        detection_method = "heuristic_guardrail"
    elif heuristic_matches and raw_prediction == 1:
        detection_method = "model+heuristic_guardrail"

    xai = artifacts.get("xai")
    explanation = xai.explain(cleaned) if xai else None

    return PromptPredictionResult(
        label=label,
        is_malicious=is_malicious,
        raw_prediction=raw_prediction,
        decision_score=round(decision_score, 4) if decision_score is not None else None,
        confidence_estimate=estimate_confidence(decision_score) if decision_score is not None else None,
        cleaned_prompt=cleaned,
        detection_method=detection_method,
        heuristic_matches=heuristic_matches,
        xai_explanation=explanation,
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        artifacts["model"] = joblib.load(MODEL_PATH)
        artifacts["vectorizer"] = joblib.load(VECTORIZER_PATH)
        artifacts["xai"] = ChameleonXAI(
            TextInferenceAdapter(artifacts["vectorizer"], artifacts["model"]),
            StaticLabelEncoder(["SAFE PROMPT", "MALICIOUS PROMPT"]),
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
    title="Prompt Injection Detection API",
    description="FastAPI service backed by the saved TF-IDF vectorizer and trained prompt injection classifier.",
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
        "service": "Prompt Injection Detection API",
        "model_type": "TF-IDF + LinearSVC",
        "artifacts": {
            "model": str(MODEL_PATH),
            "vectorizer": str(VECTORIZER_PATH),
        },
        "endpoints": {
            "GET /health": "Check whether the model artifacts are loaded",
            "POST /predict": "Classify a single prompt with XAI",
            "POST /predict-batch": "Classify multiple prompts with XAI",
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
def predict(request: PromptRequest):
    result = predict_prompt(request.prompt)
    return {
        "input_prompt": request.prompt,
        "result": serialize_result(result),
    }


@app.post("/predict-batch")
def predict_batch(request: BatchPromptRequest):
    if not request.prompts:
        raise HTTPException(status_code=400, detail="At least one prompt is required.")
    if len(request.prompts) > 100:
        raise HTTPException(status_code=400, detail="Batch size cannot exceed 100 prompts.")

    results = []
    for prompt in request.prompts:
        try:
            results.append(
                {
                    "input_prompt": prompt,
                    "result": serialize_result(predict_prompt(prompt)),
                }
            )
        except HTTPException as exc:
            results.append(
                {
                    "input_prompt": prompt,
                    "error": exc.detail,
                }
            )

    return {
        "total": len(request.prompts),
        "results": results,
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
