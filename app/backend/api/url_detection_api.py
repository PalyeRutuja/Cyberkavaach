from __future__ import annotations

import re
from contextlib import asynccontextmanager
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

import joblib
import numpy as np
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from cyberkavach_xai import TabularXAI
except ModuleNotFoundError:
    from app.backend.api.cyberkavach_xai import TabularXAI


BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "models" / "URL-Detection" / "url_detection.pkl"

FEATURE_COLUMNS = [
    "LineOfCode",
    "NoOfExternalRef",
    "NoOfSelfRef",
    "NoOfImage",
    "NoOfJS",
    "HasSocialNet",
    "NoOfCSS",
    "NoOfOtherSpecialCharsInURL",
    "HasCopyrightInfo",
    "HasDescription",
    "IsHTTPS",
    "LargestLineLength",
    "NoOfDegitsInURL",
    "URLLength",
    "DegitRatioInURL",
    "NoOfLettersInURL",
    "SpacialCharRatioInURL",
]

SOCIAL_DOMAINS = (
    "facebook.com",
    "instagram.com",
    "linkedin.com",
    "twitter.com",
    "x.com",
    "youtube.com",
    "t.me",
    "telegram.me",
    "wa.me",
    "whatsapp.com",
)

HTML_CHALLENGE_PATTERNS = (
    "captcha",
    "robot check",
    "automated access",
    "access denied",
    "verify you are human",
    "are you a robot",
    "security check",
    "cloudflare",
    "attention required",
    "enable javascript",
)

SUSPICIOUS_URL_TOKENS = (
    "login",
    "verify",
    "update",
    "secure",
    "account",
    "password",
    "payment",
    "wallet",
    "bank",
    "otp",
    "kyc",
    "claim",
    "winner",
    "lottery",
    "gift",
    "bonus",
    "free",
    "reset",
    "signin",
    "recover",
)


class URLPredictionRequest(BaseModel):
    url: str = Field(..., min_length=1, description="URL to classify")
    html_content: str | None = Field(
        default=None,
        description="Optional HTML content for the URL. If omitted, the API can fetch it.",
    )
    fetch_content: bool = Field(
        default=True,
        description="Fetch live HTML when html_content is not provided.",
    )
    timeout_seconds: int = Field(
        default=10,
        ge=1,
        le=30,
        description="Timeout used for live URL fetching.",
    )


class URLFeatureInput(BaseModel):
    LineOfCode: float
    NoOfExternalRef: float
    NoOfSelfRef: float
    NoOfImage: float
    NoOfJS: float
    HasSocialNet: float
    NoOfCSS: float
    NoOfOtherSpecialCharsInURL: float
    HasCopyrightInfo: float
    HasDescription: float
    IsHTTPS: float
    LargestLineLength: float
    NoOfDegitsInURL: float
    URLLength: float
    DegitRatioInURL: float
    NoOfLettersInURL: float
    SpacialCharRatioInURL: float


class URLFeaturePredictionRequest(BaseModel):
    features: URLFeatureInput


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    xai_loaded: bool
    model_path: str
    expected_feature_count: int
    expected_feature_columns: list[str]
    error: str | None = None


class URLPredictionResult(BaseModel):
    label: str
    is_legitimate: bool
    raw_prediction: int
    confidence: float | None = None
    detection_method: str = "model"
    heuristic_notes: list[str] = Field(default_factory=list)
    xai_explanation: dict | None = None


artifacts: dict[str, Any] = {
    "model": None,
    "xai": None,
    "loaded": False,
    "error": None,
}


def normalize_url(url: str) -> str:
    candidate = url.strip()
    if not candidate:
        raise HTTPException(status_code=400, detail="URL is required.")
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", candidate):
        candidate = f"https://{candidate}"
    parsed = urlparse(candidate)
    if not parsed.netloc:
        raise HTTPException(status_code=400, detail="Invalid URL.")
    return candidate


def count_special_chars(url: str) -> int:
    return sum(1 for ch in url if not ch.isalnum())


def canonicalize_host(host: str) -> str:
    normalized = host.lower().strip().strip(".")
    if ":" in normalized:
        normalized = normalized.split(":", 1)[0]
    if normalized.startswith("www."):
        normalized = normalized[4:]
    return normalized


def has_mixed_alphanumeric_label(host: str) -> bool:
    labels = [label for label in canonicalize_host(host).split(".") if label]
    for label in labels:
        has_alpha = any(ch.isalpha() for ch in label)
        has_digit = any(ch.isdigit() for ch in label)
        if has_alpha and has_digit:
            return True
    return False


def url_has_suspicious_tokens(url: str) -> bool:
    lowered = url.lower()
    return any(token in lowered for token in SUSPICIOUS_URL_TOKENS)


def is_clean_url_candidate(url: str, features: dict[str, float]) -> bool:
    parsed = urlparse(url)
    host = canonicalize_host(parsed.netloc or "")
    if not host or parsed.scheme.lower() != "https":
        return False
    if parsed.username or parsed.password or "@" in url:
        return False
    if host.startswith("xn--"):
        return False
    if not re.fullmatch(r"[a-z0-9.-]+", host):
        return False
    if host.count(".") < 1:
        return False
    if has_mixed_alphanumeric_label(host):
        return False
    if url_has_suspicious_tokens(url):
        return False
    if features["NoOfOtherSpecialCharsInURL"] > 8:
        return False
    if features["DegitRatioInURL"] > 0.08:
        return False
    if features["SpacialCharRatioInURL"] > 0.22:
        return False
    if features["URLLength"] > 80:
        return False
    return True


def has_degraded_html_signal(
    features: dict[str, float],
    html_used: bool,
    html_warning: str | None,
) -> bool:
    if not html_used or html_warning:
        return True

    return (
        features["LineOfCode"] <= 5
        and features["NoOfExternalRef"] <= 1
        and features["NoOfSelfRef"] <= 1
        and features["NoOfJS"] <= 1
    )


def is_same_domain(base_host: str, target_url: str) -> bool:
    parsed = urlparse(target_url)
    if not parsed.netloc:
        return True
    host = parsed.netloc.lower()
    return host == base_host or host.endswith(f".{base_host}")


class HTMLFeatureParser(HTMLParser):
    def __init__(self, base_url: str):
        super().__init__()
        self.base_url = base_url
        self.base_host = (urlparse(base_url).netloc or "").lower()
        self.no_of_image = 0
        self.no_of_js = 0
        self.no_of_css = 0
        self.no_of_self_ref = 0
        self.no_of_external_ref = 0
        self.has_description = 0
        self.has_social_net = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]):
        attr_map = {key.lower(): value for key, value in attrs}
        tag = tag.lower()

        if tag == "img":
            self.no_of_image += 1
        if tag == "script":
            self.no_of_js += 1
        if tag == "style":
            self.no_of_css += 1
        if tag == "link" and "stylesheet" in (attr_map.get("rel") or "").lower():
            self.no_of_css += 1

        if tag == "meta" and (attr_map.get("name") or "").lower() == "description":
            self.has_description = 1

        for attr_name in ("href", "src"):
            raw_value = attr_map.get(attr_name)
            if not raw_value:
                continue

            absolute = urljoin(self.base_url, raw_value)
            if any(domain in absolute.lower() for domain in SOCIAL_DOMAINS):
                self.has_social_net = 1

            if is_same_domain(self.base_host, absolute):
                self.no_of_self_ref += 1
            else:
                self.no_of_external_ref += 1


def fetch_html(url: str, timeout_seconds: int) -> str:
    request = Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36"
            ),
            "Accept": (
                "text/html,application/xhtml+xml,application/xml;q=0.9,"
                "image/avif,image/webp,image/apng,*/*;q=0.8"
            ),
            "Accept-Language": "en-US,en;q=0.9",
            "Cache-Control": "no-cache",
            "Pragma": "no-cache",
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "none",
            "Upgrade-Insecure-Requests": "1",
        },
    )
    try:
        with urlopen(request, timeout=timeout_seconds) as response:
            charset = response.headers.get_content_charset() or "utf-8"
            return response.read().decode(charset, errors="replace")
    except HTTPError as exc:
        if exc.code == 403:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Failed to fetch URL content: HTTP 403. "
                    "The site likely blocked automated scraping or server-side requests."
                ),
            )
        raise HTTPException(status_code=400, detail=f"Failed to fetch URL content: HTTP {exc.code}.")
    except URLError as exc:
        raise HTTPException(status_code=400, detail=f"Failed to fetch URL content: {exc.reason}.")
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to fetch URL content: {exc}")


def get_html_for_analysis(
    url: str,
    html_content: str | None,
    fetch_content: bool,
    timeout_seconds: int,
) -> tuple[str | None, str | None, dict[str, Any] | None]:
    if html_content is not None:
        return html_content, None, None

    if not fetch_content:
        return None, None, None

    try:
        fetched_html = fetch_html(url, timeout_seconds)
    except HTTPException as exc:
        detail = exc.detail if isinstance(exc.detail, str) else "Failed to fetch URL content."
        return (
            None,
            f"{detail} Falling back to URL-only analysis.",
            {
                "usable": False,
                "reason": detail,
                "fetch_error": True,
            },
        )

    html_diagnostics = inspect_fetched_html(fetched_html)
    if html_diagnostics["usable"]:
        return fetched_html, None, html_diagnostics

    return None, html_diagnostics["reason"], html_diagnostics


def derive_html_lines(html_content: str) -> list[str]:
    raw_lines = [line.strip() for line in html_content.splitlines() if line.strip()]
    if len(raw_lines) > 1:
        return raw_lines

    compact = re.sub(r">\s+<", "><", html_content.strip())
    tag_split_lines = [segment.strip() for segment in re.split(r"(?=<)|(?<=>)", compact) if segment.strip()]
    if tag_split_lines:
        return tag_split_lines

    return [html_content.strip()] if html_content.strip() else []


def inspect_fetched_html(html_content: str) -> dict[str, Any]:
    lowered_html = html_content.lower()
    title_match = re.search(r"<title[^>]*>(.*?)</title>", html_content, flags=re.IGNORECASE | re.DOTALL)
    title = re.sub(r"\s+", " ", title_match.group(1)).strip() if title_match else ""
    tag_count = len(re.findall(r"<[a-zA-Z!/][^>]*>", html_content))
    text_length = len(html_content.strip())

    matched_pattern = next(
        (pattern for pattern in HTML_CHALLENGE_PATTERNS if pattern in lowered_html or pattern in title.lower()),
        None,
    )

    if matched_pattern:
        return {
            "usable": False,
            "reason": f"Fetched page looked like a bot-protection or challenge page ({matched_pattern}).",
            "title": title or None,
            "tag_count": tag_count,
            "text_length": text_length,
        }

    if text_length < 200 or tag_count < 3:
        return {
            "usable": False,
            "reason": "Fetched page was too small to represent a normal website reliably.",
            "title": title or None,
            "tag_count": tag_count,
            "text_length": text_length,
        }

    return {
        "usable": True,
        "reason": None,
        "title": title or None,
        "tag_count": tag_count,
        "text_length": text_length,
    }


def extract_features(url: str, html_content: str | None) -> dict[str, float]:
    normalized_url = normalize_url(url)
    parsed = urlparse(normalized_url)
    url_length = len(normalized_url)
    digit_count = sum(1 for char in normalized_url if char.isdigit())
    letter_count = sum(1 for char in normalized_url if char.isalpha())
    special_char_count = count_special_chars(normalized_url)

    features: dict[str, float] = {
        "LineOfCode": 0.0,
        "NoOfExternalRef": 0.0,
        "NoOfSelfRef": 0.0,
        "NoOfImage": 0.0,
        "NoOfJS": 0.0,
        "HasSocialNet": 0.0,
        "NoOfCSS": 0.0,
        "NoOfOtherSpecialCharsInURL": float(special_char_count),
        "HasCopyrightInfo": 0.0,
        "HasDescription": 0.0,
        "IsHTTPS": 1.0 if parsed.scheme.lower() == "https" else 0.0,
        "LargestLineLength": 0.0,
        "NoOfDegitsInURL": float(digit_count),
        "URLLength": float(url_length),
        "DegitRatioInURL": float(digit_count / url_length) if url_length else 0.0,
        "NoOfLettersInURL": float(letter_count),
        "SpacialCharRatioInURL": float(special_char_count / url_length) if url_length else 0.0,
    }

    if html_content is None:
        return features

    lines = derive_html_lines(html_content)
    parser = HTMLFeatureParser(normalized_url)
    parser.feed(html_content)

    lowered_html = html_content.lower()
    has_copyright = (
        "copyright" in lowered_html or "&copy;" in lowered_html or chr(169) in html_content
    )
    features.update(
        {
            "LineOfCode": float(len(lines)),
            "NoOfExternalRef": float(parser.no_of_external_ref),
            "NoOfSelfRef": float(parser.no_of_self_ref),
            "NoOfImage": float(parser.no_of_image),
            "NoOfJS": float(parser.no_of_js),
            "HasSocialNet": float(parser.has_social_net),
            "NoOfCSS": float(parser.no_of_css),
            "HasCopyrightInfo": float(has_copyright),
            "HasDescription": float(parser.has_description),
            "LargestLineLength": float(max((len(line) for line in lines), default=0)),
        }
    )
    return features


def build_feature_vector(features: dict[str, float]) -> np.ndarray:
    missing = [column for column in FEATURE_COLUMNS if column not in features]
    if missing:
        raise HTTPException(status_code=400, detail=f"Missing features: {', '.join(missing)}")
    ordered = [float(features[column]) for column in FEATURE_COLUMNS]
    return np.asarray([ordered], dtype=float)


def serialize_result(result: URLPredictionResult) -> dict[str, Any]:
    if hasattr(result, "model_dump"):
        return result.model_dump()
    return result.dict()


def predict_from_vector(
    vector: np.ndarray,
    url: str,
    features: dict[str, float],
    html_used: bool,
    html_warning: str | None,
) -> URLPredictionResult:
    if not artifacts["loaded"]:
        raise HTTPException(
            status_code=503,
            detail={
                "message": "URL detection model is not available.",
                "error": artifacts["error"],
            },
        )

    model = artifacts["model"]
    raw_prediction = int(model.predict(vector)[0])
    confidence = None
    if hasattr(model, "predict_proba"):
        probabilities = model.predict_proba(vector)[0]
        confidence = float(max(probabilities))
    xai = artifacts.get("xai")
    explanation = xai.explain(features) if xai else None

    is_legitimate = raw_prediction == 1
    detection_method = "model"
    heuristic_notes: list[str] = []

    if (
        not is_legitimate
        and is_clean_url_candidate(url, features)
        and has_degraded_html_signal(features, html_used, html_warning)
    ):
        is_legitimate = True
        confidence = max(confidence or 0.0, 0.95)
        detection_method = "clean_structure_guardrail"
        heuristic_notes.append(
            "Clean-structure guardrail applied because the URL looked structurally normal and the HTML signal was weak or unavailable."
        )

    return URLPredictionResult(
        label="LEGITIMATE URL" if is_legitimate else "MALICIOUS URL",
        is_legitimate=is_legitimate,
        raw_prediction=raw_prediction,
        confidence=round(confidence, 4) if confidence is not None else None,
        detection_method=detection_method,
        heuristic_notes=heuristic_notes,
        xai_explanation=explanation,
    )


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        artifacts["model"] = joblib.load(MODEL_PATH)
        artifacts["xai"] = TabularXAI(
            artifacts["model"],
            feature_names=FEATURE_COLUMNS,
            class_names=["MALICIOUS URL", "LEGITIMATE URL"],
        )
        artifacts["loaded"] = True
        artifacts["error"] = None
    except Exception as exc:
        artifacts["model"] = None
        artifacts["xai"] = None
        artifacts["loaded"] = False
        artifacts["error"] = f"{type(exc).__name__}: {exc}"
    yield


app = FastAPI(
    title="URL Detection API",
    description=(
        "FastAPI service backed by the saved RandomForest URL detection model. "
        "It supports direct inference from the 17 trained features and best-effort "
        "feature extraction from a live URL plus HTML content."
    ),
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
        "service": "URL Detection API",
        "model_type": "RandomForestClassifier",
        "model_path": str(MODEL_PATH),
        "expected_feature_columns": FEATURE_COLUMNS,
        "endpoints": {
            "GET /health": "Check whether the model is loaded",
            "POST /extract-features": "Extract the 17 model features from a URL and optional HTML",
            "POST /predict": "Fetch or accept HTML, extract features, classify a URL, and include XAI",
            "POST /predict-features": "Classify precomputed feature values directly with XAI",
        },
    }


@app.get("/health", response_model=HealthResponse)
def health():
    return HealthResponse(
        status="active" if artifacts["loaded"] else "degraded",
        model_loaded=artifacts["model"] is not None,
        xai_loaded=artifacts["xai"] is not None,
        model_path=str(MODEL_PATH),
        expected_feature_count=len(FEATURE_COLUMNS),
        expected_feature_columns=FEATURE_COLUMNS,
        error=artifacts["error"],
    )


@app.post("/extract-features")
def extract_url_features(request: URLPredictionRequest):
    normalized_url = normalize_url(request.url)
    html_content, html_warning, html_diagnostics = get_html_for_analysis(
        normalized_url,
        request.html_content,
        request.fetch_content,
        request.timeout_seconds,
    )

    features = extract_features(normalized_url, html_content)
    return {
        "url": normalized_url,
        "html_used": html_content is not None,
        "html_warning": html_warning,
        "html_diagnostics": html_diagnostics,
        "features": features,
    }


@app.post("/predict")
def predict(request: URLPredictionRequest):
    normalized_url = normalize_url(request.url)
    html_content, html_warning, html_diagnostics = get_html_for_analysis(
        normalized_url,
        request.html_content,
        request.fetch_content,
        request.timeout_seconds,
    )

    features = extract_features(normalized_url, html_content)
    vector = build_feature_vector(features)
    result = predict_from_vector(
        vector,
        normalized_url,
        features,
        html_content is not None,
        html_warning,
    )
    return {
        "url": normalized_url,
        "html_used": html_content is not None,
        "html_warning": html_warning,
        "html_diagnostics": html_diagnostics,
        "features": features,
        "result": serialize_result(result),
    }


@app.post("/predict-features")
def predict_features(request: URLFeaturePredictionRequest):
    feature_values = request.features.dict()
    vector = build_feature_vector(feature_values)
    synthetic_url = "https://feature-input.local"
    result = predict_from_vector(vector, synthetic_url, feature_values, False, None)
    return {
        "features": feature_values,
        "result": serialize_result(result),
    }


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8000)
