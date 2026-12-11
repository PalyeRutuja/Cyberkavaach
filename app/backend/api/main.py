from __future__ import annotations

import importlib.util
import io
import os
import sys
from contextlib import AsyncExitStack, asynccontextmanager, redirect_stderr, redirect_stdout
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover - handled gracefully at runtime
    load_dotenv = None  # type: ignore[assignment]


API_DIR = Path(__file__).resolve().parent
BASE_DIR = API_DIR.parent

if load_dotenv is not None:
    env_path = BASE_DIR.parent.parent / ".env.local"
    if env_path.exists():
        load_dotenv(env_path)

NOTEBOOK_COVERAGE = [
    {
        "notebook": "training/phishing.ipynb",
        "model_files": [
            "models/Email-SMS/phishing_svm_model.pkl",
            "models/Email-SMS/phishing_vectorizer.pkl",
        ],
        "service": "phishing",
        "api_file": "api/phishing_api.py",
        "prefix": "/phishing",
    },
    {
        "notebook": "training/prompt_injection.ipynb",
        "model_files": [
            "models/Prompt-Injection/prompt_injection_model.pkl",
            "models/Prompt-Injection/prompt_vectorizer.pkl",
        ],
        "service": "prompt_injection",
        "api_file": "api/prompt_injection_api.py",
        "prefix": "/prompt-injection",
    },
    {
        "notebook": "training/url_detection.ipynb",
        "model_files": [
            "models/URL-Detection/url_detection.pkl",
        ],
        "service": "url_detection",
        "api_file": "api/url_detection_api.py",
        "prefix": "/url-detection",
    },
    {
        "notebook": "training/model_train.ipynb",
        "supporting_notebook": "training/data_prep.ipynb",
        "model_files": [
            "models/login-signup/cyberkavach_brain.pkl",
        ],
        "service": "classify",
        "api_file": "api/classify_api.py",
        "prefix": "/classify",
        "utility_files": [
            "api/login_signup.py",
            "api/cyberkavach_xai.py",
        ],
    },
]

SERVICE_SPECS = [
    {
        "name": "analyze",
        "module_name": "backend_analyze_api",
        "relative_path": Path("analyze_api.py"),
        "prefix": "/analyze",
        "description": "Unified phishing analyzer with persistence",
    },
    {
        "name": "phishing",
        "module_name": "backend_phishing_api",
        "relative_path": Path("phishing_api.py"),
        "prefix": "/phishing",
        "description": "Email and SMS phishing detection",
    },
    {
        "name": "prompt_injection",
        "module_name": "backend_prompt_injection_api",
        "relative_path": Path("prompt_injection_api.py"),
        "prefix": "/prompt-injection",
        "description": "Prompt injection detection",
    },
    {
        "name": "url_detection",
        "module_name": "backend_url_detection_api",
        "relative_path": Path("url_detection_api.py"),
        "prefix": "/url-detection",
        "description": "URL safety classification",
    },
    {
        "name": "classify",
        "module_name": "backend_classify_api",
        "relative_path": Path("classify_api.py"),
        "prefix": "/classify",
        "extra_prefixes": ["/login-signup"],
        "description": "CyberKavach login/signup request classifier",
    },
    {
        "name": "deepfake",
        "module_name": "backend_deepfake_api",
        "relative_path": Path("deepfake.py"),
        "prefix": "/deepfake",
        "description": "Deepfake image and video detection",
    },
]

ENABLE_DEEPFAKE = os.getenv("ENABLE_DEEPFAKE", "0").strip().lower() not in {"0", "false", "no", "off"}

MODULE_STATES: dict[str, dict[str, Any]] = {}
SERVICE_STATES: dict[str, dict[str, Any]] = {}
SERVICE_MODULES: dict[str, Any] = {}
LOADED_SERVICE_APPS: list[FastAPI] = []


class NoOpChameleonXAI:
    def __init__(self, *args: Any, **kwargs: Any):
        self.args = args
        self.kwargs = kwargs

    def explain(self, text: str):
        return None


class NoOpStaticLabelEncoder:
    def __init__(self, classes: list[str]):
        self.classes_ = classes


class NoOpTextInferenceAdapter:
    def __init__(self, vectorizer: Any, model: Any):
        self.vectorizer = vectorizer
        self.model = model


def load_module(
    module_name: str,
    relative_path: Path,
    aliases: list[str] | None = None,
    suppress_output: bool = True,
) -> tuple[Any | None, str | None]:
    file_path = API_DIR / relative_path
    spec = importlib.util.spec_from_file_location(module_name, file_path)
    if spec is None or spec.loader is None:
        return None, f"Could not create import spec for {file_path}."

    module = importlib.util.module_from_spec(spec)
    stdout_buffer = io.StringIO()
    stderr_buffer = io.StringIO()

    try:
        if suppress_output:
            with redirect_stdout(stdout_buffer), redirect_stderr(stderr_buffer):
                spec.loader.exec_module(module)
        else:
            spec.loader.exec_module(module)
    except Exception as exc:
        captured = []
        if stdout_buffer.getvalue().strip():
            captured.append(f"stdout: {stdout_buffer.getvalue().strip()}")
        if stderr_buffer.getvalue().strip():
            captured.append(f"stderr: {stderr_buffer.getvalue().strip()}")
        details = f"{type(exc).__name__}: {exc}"
        if captured:
            details = f"{details} | {' | '.join(captured)}"
        return None, details

    sys.modules[module_name] = module
    for alias in aliases or []:
        sys.modules[alias] = module
    return module, None


def build_unavailable_service(name: str, description: str, error: str) -> FastAPI:
    service_app = FastAPI(
        title=f"{name} unavailable",
        description=f"Fallback service for {name} when the real app cannot be loaded.",
    )

    @service_app.get("/")
    def service_root():
        return {
            "service": name,
            "description": description,
            "status": "degraded",
            "error": error,
        }

    @service_app.get("/health")
    def service_health():
        return {
            "service": name,
            "status": "degraded",
            "loaded": False,
            "error": error,
        }

    @service_app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def service_unavailable(path: str):
        return JSONResponse(
            status_code=503,
            content={
                "service": name,
                "status": "degraded",
                "loaded": False,
                "path": f"/{path}" if path else "/",
                "error": error,
            },
        )

    return service_app


def register_fallback_module(alias: str, attributes: dict[str, Any]):
    fallback_module = type(sys)(alias)
    for key, value in attributes.items():
        setattr(fallback_module, key, value)
    sys.modules[alias] = fallback_module


def get_service_runtime_state(name: str) -> dict[str, Any]:
    state = SERVICE_STATES[name]
    module = SERVICE_MODULES.get(name)
    if module is None:
        return {
            "status": "degraded",
            "ready": False,
            "detail": state["error"],
        }

    if name in {"phishing", "prompt_injection", "url_detection"}:
        artifacts = getattr(module, "artifacts", {})
        return {
            "status": "active" if artifacts.get("loaded") else "degraded",
            "ready": bool(artifacts.get("loaded")),
            "detail": artifacts.get("error"),
        }

    if name == "classify":
        ml_defense = getattr(module, "ml_defense", None)
        model_ready = bool(ml_defense and getattr(ml_defense, "model", None))
        return {
            "status": "active" if model_ready else "degraded",
            "ready": model_ready,
            "detail": getattr(ml_defense, "load_error", None) if ml_defense else state["error"],
        }

    if name == "deepfake":
        image_ready = bool(getattr(module, "image_model_loaded", False))
        video_ready = bool(getattr(module, "video_model_loaded", False))
        return {
            "status": "active" if (image_ready or video_ready) else "degraded",
            "ready": image_ready or video_ready,
            "detail": {
                "image_model_error": getattr(module, "image_model_error", None),
                "video_model_error": getattr(module, "video_model_error", None),
            },
        }

    return {
        "status": "active" if state["loaded"] else "degraded",
        "ready": state["loaded"],
        "detail": state["error"],
    }


def bootstrap_dependencies():
    dependency_specs = [
        {
            "name": "cyberkavach_xai",
            "module_name": "backend_cyberkavach_xai",
            "relative_path": Path("cyberkavach_xai.py"),
            "aliases": ["chameleon_xai", "cyberkavach_xai"],
        },
        {
            "name": "login_signup_engine",
            "module_name": "backend_login_signup_engine",
            "relative_path": Path("login_signup.py"),
            "aliases": ["chameleon_engine", "login_signup"],
        },
    ]

    for dependency in dependency_specs:
        module, error = load_module(
            module_name=dependency["module_name"],
            relative_path=dependency["relative_path"],
            aliases=dependency.get("aliases"),
        )
        MODULE_STATES[dependency["name"]] = {
            "loaded": module is not None,
            "path": str(API_DIR / dependency["relative_path"]),
            "aliases": dependency.get("aliases", []),
            "error": error,
        }

    if not MODULE_STATES.get("cyberkavach_xai", {}).get("loaded", False):
        register_fallback_module(
            alias="chameleon_xai",
            attributes={"ChameleonXAI": NoOpChameleonXAI},
        )
        register_fallback_module(
            alias="cyberkavach_xai",
            attributes={
                "ChameleonXAI": NoOpChameleonXAI,
                "StaticLabelEncoder": NoOpStaticLabelEncoder,
                "TextInferenceAdapter": NoOpTextInferenceAdapter,
                "TabularXAI": NoOpChameleonXAI,
            },
        )
        MODULE_STATES["cyberkavach_xai"]["fallback_loaded"] = True
        MODULE_STATES["cyberkavach_xai"]["fallback_note"] = (
            "Loaded a no-op chameleon_xai fallback so dependent services can still mount."
        )

    if not MODULE_STATES.get("login_signup_engine", {}).get("loaded", False):
        module, error = load_module(
            module_name="backend_login_signup_engine_retry",
            relative_path=Path("login_signup.py"),
            aliases=["chameleon_engine", "login_signup"],
        )
        MODULE_STATES["login_signup_engine"] = {
            "loaded": module is not None,
            "path": str(API_DIR / Path("login_signup.py")),
            "aliases": ["chameleon_engine", "login_signup"],
            "error": error,
        }


bootstrap_dependencies()


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with AsyncExitStack() as stack:
        for service_app in LOADED_SERVICE_APPS:
            await stack.enter_async_context(service_app.router.lifespan_context(service_app))
        yield


app = FastAPI(
    title="CyberKavach Unified Backend",
    description=(
        "Single FastAPI entrypoint that mounts each backend ML service and reports "
        "service health without taking the whole backend down when one service fails."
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


for service in SERVICE_SPECS:
    if service["name"] == "deepfake" and not ENABLE_DEEPFAKE:
        module = None
        error = "Disabled by configuration. Set ENABLE_DEEPFAKE=1 to enable heavy models."
        loaded = False
        mounted_app = build_unavailable_service(
            name=service["name"],
            description=service["description"],
            error=error,
        )
    else:
        module, error = load_module(
            module_name=service["module_name"],
            relative_path=service["relative_path"],
        )

        loaded = module is not None and hasattr(module, "app")
        if loaded:
            mounted_app = module.app
            error = None
            LOADED_SERVICE_APPS.append(mounted_app)
        else:
            mounted_app = build_unavailable_service(
                name=service["name"],
                description=service["description"],
                error=error or "Service module loaded but no FastAPI app was exposed.",
            )

    all_prefixes = [service["prefix"], *service.get("extra_prefixes", [])]
    for prefix in all_prefixes:
        app.mount(prefix, mounted_app)

    SERVICE_STATES[service["name"]] = {
        "loaded": loaded,
        "prefix": service["prefix"],
        "all_prefixes": all_prefixes,
        "path": str(API_DIR / service["relative_path"]),
        "description": service["description"],
        "error": error,
    }
    SERVICE_MODULES[service["name"]] = module


@app.get("/")
def root():
    return {
        "service": "CyberKavach Unified Backend",
        "xai_utility": {
            "module": "api/cyberkavach_xai.py",
            "loaded": MODULE_STATES.get("cyberkavach_xai", {}).get("loaded", False),
            "aliases": MODULE_STATES.get("cyberkavach_xai", {}).get("aliases", []),
            "error": MODULE_STATES.get("cyberkavach_xai", {}).get("error"),
        },
        "services": [
            {
                "name": name,
                "prefix": state["prefix"],
                "all_prefixes": state.get("all_prefixes", [state["prefix"]]),
                "loaded": state["loaded"],
                "description": state["description"],
            }
            for name, state in SERVICE_STATES.items()
        ],
        "notebook_coverage": NOTEBOOK_COVERAGE,
    }


@app.get("/health")
def health():
    runtime_services = {
        name: {
            **state,
            "runtime": get_service_runtime_state(name),
        }
        for name, state in SERVICE_STATES.items()
    }
    ready_services = sum(1 for state in runtime_services.values() if state["runtime"]["ready"])
    total_services = len(SERVICE_STATES)
    status = "active" if ready_services == total_services else "degraded"

    return {
        "status": status,
        "ready_services": ready_services,
        "total_services": total_services,
        "dependencies": MODULE_STATES,
        "services": runtime_services,
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000, reload=False)
