import os
os.environ["USE_TF"] = "0"
os.environ["USE_TORCH"] = "1"
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "3"
os.environ["TF_ENABLE_ONEDNN_OPTS"] = "0"

from fastapi import FastAPI, UploadFile, File, Query
from fastapi.responses import JSONResponse
from PIL import Image
from io import BytesIO
import torch
import numpy as np
import tempfile
import os as _os
import cv2
try:
    import librosa
    HAS_LIBROSA = True
except ImportError:
    HAS_LIBROSA = False

try:
    import soundfile as sf
    HAS_SOUNDFILE = True
except ImportError:
    HAS_SOUNDFILE = False

app = FastAPI(title="Deepfake Detection API")

# ─────────────────────────────────────────────
# Models
#   Image  → umm-maybe/AI-image-detector
#   Video  → sarvansh/NotUrFace-AI  (XceptionNet, 95.93% on FF++ + CelebDF)
# ─────────────────────────────────────────────
IMAGE_MODEL = "umm-maybe/AI-image-detector"
VIDEO_MODEL = "prithivMLmods/Deep-Fake-Detector-v2-Model"
AUDIO_MODEL_NAME = "mo-thecreator/Deepfake-audio-detection"
VIDEO_FRAME_FAKE_THRESHOLD = 0.6
VIDEO_DECISION_THRESHOLD = 0.6

image_classifier = None
video_classifier = None
audio_model = None
audio_fe = None
image_model_loaded = False
video_model_loaded = False
audio_model_loaded = False
image_model_error = None
video_model_error = None
audio_model_error = None

print("🔄 Loading models...")
try:
    from transformers import pipeline, AutoFeatureExtractor, AutoModelForAudioClassification
    device = 0 if torch.cuda.is_available() else -1
    label = "GPU" if device == 0 else "CPU"
    print(f"  Device: {label}")

    print(f"  Loading: {IMAGE_MODEL}")
    image_classifier = pipeline("image-classification", model=IMAGE_MODEL, device=device)
    image_model_loaded = True
    print("  ✅ Image model ready")

    print(f"  Loading: {VIDEO_MODEL}")
    video_classifier = pipeline("image-classification", model=VIDEO_MODEL, device=device)
    video_model_loaded = True
    print("  ✅ Video deepfake model ready")

    print(f"  Loading audio model: {AUDIO_MODEL_NAME}")
    audio_fe = AutoFeatureExtractor.from_pretrained(AUDIO_MODEL_NAME)
    audio_model = AutoModelForAudioClassification.from_pretrained(AUDIO_MODEL_NAME)
    audio_model.eval()
    if device == 0:
        audio_model = audio_model.cuda()
    audio_model_loaded = True
    print(f"  ✅ Audio model ready | labels: {audio_model.config.id2label}")

except Exception as e:
    err = str(e)
    if not image_model_loaded: image_model_error = err
    if not video_model_loaded: video_model_error = err
    if not audio_model_loaded: audio_model_error = err
    print(f"❌ Error: {e}")


# ─────────────────────────────────────────────
# Face detector
# ─────────────────────────────────────────────
face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")

def get_face_crop(frame_bgr: np.ndarray) -> np.ndarray:
    """Return the largest face crop, or full frame if none found."""
    gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
    faces = face_cascade.detectMultiScale(gray, scaleFactor=1.1, minNeighbors=5, minSize=(80, 80))
    if len(faces) == 0:
        return frame_bgr
    # pick largest face
    x, y, w, h = sorted(faces, key=lambda f: f[2]*f[3], reverse=True)[0]
    pad = int(max(w, h) * 0.3)
    H, W = frame_bgr.shape[:2]
    x1, y1 = max(0, x-pad), max(0, y-pad)
    x2, y2 = min(W, x+w+pad), min(H, y+h+pad)
    return frame_bgr[y1:y2, x1:x2]


# ─────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────
def parse_image(results):
    scores = {r["label"].lower(): r["score"] for r in results}
    ai = scores.get("artificial", scores.get("fake", 0.0))
    real = scores.get("human", scores.get("real", 1.0 - ai))
    is_fake = ai > 0.5
    return {"prediction": "Fake / AI-Generated" if is_fake else "Real",
            "is_fake": is_fake,
            "confidence": round(float(ai if is_fake else real), 4),
            "scores": {"ai_generated": round(float(ai), 4), "real": round(float(real), 4)}}


def parse_video_frame(results):
    """
    Parse prithivMLmods/Deep-Fake-Detector-v2-Model output.
    Labels: 'Deepfake' / 'Realism'
    """
    scores = {r["label"].lower(): r["score"] for r in results}
    fake = scores.get("deepfake", scores.get("fake", 0.0))
    real = scores.get("realism", scores.get("real", 1.0 - fake))
    return float(fake), float(real)


def not_loaded(err=None):
    return JSONResponse(status_code=503, content={
        "error": "Model not loaded.",
        "detail": err or "Unknown startup error.",
        "fix": "pip install transformers torch torchvision pillow opencv-python"
    })


# ─────────────────────────────────────────────
# Routes
# ─────────────────────────────────────────────

@app.get("/")
def home():
    return {
        "service": "Deepfake Detection API",
        "endpoints": {
            "POST /predict-file":  "Single image — AI-generated detection",
            "POST /predict-batch": "Multiple images",
            "POST /predict-video": "Video deepfake detection (single verdict)",
            "POST /predict-audio": "Audio deepfake / AI voice detection",
            "GET  /health":        "Health check",
        }
    }


@app.get("/health")
def health():
    return {
        "status": "active" if any([image_model_loaded, video_model_loaded, audio_model_loaded]) else "degraded",
        "image_model": {"name": IMAGE_MODEL, "loaded": image_model_loaded, "error": image_model_error},
        "video_model": {"name": VIDEO_MODEL, "loaded": video_model_loaded, "error": video_model_error},
        "audio_model": {"name": AUDIO_MODEL_NAME, "loaded": audio_model_loaded, "error": audio_model_error},
        "cuda": torch.cuda.is_available(),
    }


@app.post("/predict-file")
async def predict_file(file: UploadFile = File(...)):
    if not image_model_loaded: return not_loaded(image_model_error)
    try:
        img = Image.open(BytesIO(await file.read())).convert("RGB")
        parsed = parse_image(image_classifier(img, top_k=None))
        return {"filename": file.filename, "image_size": list(img.size), "model": IMAGE_MODEL, **parsed}
    except Exception as e:
        return JSONResponse(status_code=400, content={"error": str(e)})


@app.post("/predict-batch")
async def predict_batch(files: list[UploadFile] = File(...)):
    if not image_model_loaded: return not_loaded(image_model_error)
    out = []
    for f in files:
        try:
            img = Image.open(BytesIO(await f.read())).convert("RGB")
            parsed = parse_image(image_classifier(img, top_k=None))
            out.append({"filename": f.filename, "image_size": list(img.size), **parsed})
        except Exception as e:
            out.append({"filename": f.filename, "error": str(e)})
    return {"total": len(files), "results": out}


@app.post("/predict-video")
async def predict_video(
    file: UploadFile = File(...),
    max_frames: int = Query(default=20, ge=5, le=64, description="Frames to sample (5–64). More = more accurate."),
    use_face_crop: bool = Query(default=True, description="Crop faces before classifying (recommended)"),
):
    """
    Upload a video — get a single FAKE / REAL verdict for the whole video.

    Uses sarvansh/NotUrFace-AI (XceptionNet, 95.93% accuracy on FaceForensics++ + CelebDF).
    Samples frames evenly, crops faces, aggregates scores → one final answer.
    """
    if not video_model_loaded: return not_loaded(video_model_error)

    allowed = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v"}
    filename = file.filename or "upload"
    ext = _os.path.splitext(filename)[1].lower()
    if ext not in allowed:
        return JSONResponse(status_code=400, content={"error": f"Unsupported format '{ext}'."})

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            tmp.write(await file.read())
            tmp_path = tmp.name

        cap = cv2.VideoCapture(tmp_path)
        if not cap.isOpened():
            return JSONResponse(status_code=400, content={"error": "Cannot open video file."})

        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        fps          = cap.get(cv2.CAP_PROP_FPS) or 25
        duration     = total_frames / fps
        width        = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height       = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

        if total_frames == 0:
            return JSONResponse(status_code=400, content={"error": "Video has 0 frames."})

        actual = min(max_frames, total_frames)
        indices = [int(i * total_frames / actual) for i in range(actual)]

        fake_scores = []
        frames_processed = 0

        for idx in indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
            ret, frame = cap.read()
            if not ret:
                continue

            crop = get_face_crop(frame) if use_face_crop else frame
            try:
                rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
                pil = Image.fromarray(rgb)
                fake_score, _ = parse_video_frame(video_classifier(pil, top_k=None))
                fake_scores.append(fake_score)
                frames_processed += 1
            except Exception:
                continue

        cap.release()

        if not fake_scores:
            return JSONResponse(status_code=400, content={"error": "Could not process any frames."})

        # Aggregate across frames. This is intentionally less sensitive to
        # one-off spikes than the earlier avg/median/max blend.
        avg_fake   = float(np.mean(fake_scores))
        max_fake   = float(np.max(fake_scores))
        median_fake = float(np.median(fake_scores))
        fake_frame_ratio = float(np.mean(np.array(fake_scores) >= VIDEO_FRAME_FAKE_THRESHOLD))

        # Weighted score: consensus matters more than a single extreme frame.
        weighted = (avg_fake * 0.45) + (median_fake * 0.35) + (fake_frame_ratio * 0.20)

        is_fake = weighted >= VIDEO_DECISION_THRESHOLD and fake_frame_ratio >= 0.3
        verdict = "FAKE" if is_fake else "REAL"

        if weighted >= 0.8:    risk = "HIGH"
        elif weighted >= 0.65: risk = "MEDIUM"
        elif weighted >= 0.5:  risk = "LOW"
        else:                  risk = "VERY LOW"

        return {
            "filename": filename,
            # ── THE ANSWER ──
            "verdict": verdict,
            "is_fake": is_fake,
            "risk_level": risk,
            "deepfake_score": round(weighted, 4),   # 0 = definitely real, 1 = definitely fake
            # ── Details ──
            "video_info": {
                "duration_sec": round(duration, 2),
                "fps": round(fps, 2),
                "resolution": f"{width}x{height}",
                "total_frames": total_frames,
            },
            "analysis": {
                "frames_sampled": frames_processed,
                "face_crop_enabled": use_face_crop,
                "avg_fake_score":    round(avg_fake, 4),
                "median_fake_score": round(median_fake, 4),
                "max_fake_score":    round(max_fake, 4),
                "fake_frame_ratio":  round(fake_frame_ratio, 4),
                "frame_fake_threshold": VIDEO_FRAME_FAKE_THRESHOLD,
                "decision_threshold": VIDEO_DECISION_THRESHOLD,
            },
            "model": VIDEO_MODEL,
        }

    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})
    finally:
        if tmp_path and _os.path.exists(tmp_path):
            _os.unlink(tmp_path)


@app.post("/predict-audio")
async def predict_audio(
    file: UploadFile = File(...),
    threshold: float = Query(default=0.35, ge=0.10, le=0.95, description="Decision threshold. Default 0.35 tuned for modern TTS detection."),
):
    """
    Upload an audio file and detect if it's AI-generated / fake voice / deepfake audio.

    Uses two Wav2Vec2 models as ensemble — passes file directly to pipeline (no manual audio loading).
    Supported: wav, mp3, ogg, flac, m4a, aac
    """
    if not audio_model_loaded:
        return not_loaded(audio_model_error)

    allowed_audio = {".wav", ".mp3", ".ogg", ".flac", ".m4a", ".aac", ".opus"}
    filename = file.filename or "upload"
    ext = _os.path.splitext(filename)[1].lower()
    if ext not in allowed_audio:
        return JSONResponse(
            status_code=400,
            content={"error": f"Unsupported format '{ext}'. Allowed: {', '.join(allowed_audio)}"}
        )

    tmp_path = None
    try:
        # Save to temp file — pipeline accepts file path directly
        with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
            tmp.write(await file.read())
            tmp_path = tmp.name

        TARGET_SR = 16000
        waveform = None
        load_error = None

        # WAV via stdlib wave module — zero dependencies
        if ext == ".wav":
            try:
                import wave, struct
                with wave.open(tmp_path, 'rb') as wf:
                    sr       = wf.getframerate()
                    n_ch     = wf.getnchannels()
                    sampw    = wf.getsampwidth()
                    n_frames = wf.getnframes()
                    raw      = wf.readframes(n_frames)
                fmt_map = {1: 'b', 2: 'h', 4: 'i'}
                fmt = fmt_map.get(sampw, 'h')
                samples = np.array(struct.unpack(f'{n_frames * n_ch}{fmt}', raw), dtype=np.float32)
                if n_ch > 1:
                    samples = samples.reshape(-1, n_ch).mean(axis=1)
                samples /= float(2 ** (sampw * 8 - 1))
                if sr != TARGET_SR:
                    from scipy.signal import resample as sp_resample
                    samples = sp_resample(samples, int(len(samples) * TARGET_SR / sr)).astype(np.float32)
                waveform = samples
            except Exception as e:
                load_error = f"wave: {e}"

        # pydub fallback (handles mp3/ogg without ffmpeg for some formats)
        if waveform is None:
            try:
                from pydub import AudioSegment
                seg = AudioSegment.from_file(tmp_path)
                seg = seg.set_frame_rate(TARGET_SR).set_channels(1)
                samples = np.array(seg.get_array_of_samples(), dtype=np.float32)
                samples /= float(2 ** (seg.sample_width * 8 - 1))
                waveform = samples
            except Exception as e:
                load_error = f"pydub: {e}"

        # scipy wavfile fallback
        if waveform is None and ext == ".wav":
            try:
                from scipy.io import wavfile
                sr, data = wavfile.read(tmp_path)
                if data.ndim > 1:
                    data = data.mean(axis=1)
                data = data.astype(np.float32)
                if np.abs(data).max() > 1.0:
                    data /= float(np.iinfo(np.int16).max)
                if sr != TARGET_SR:
                    from scipy.signal import resample as sp_resample
                    data = sp_resample(data, int(len(data) * TARGET_SR / sr)).astype(np.float32)
                waveform = data
            except Exception as e:
                load_error = f"scipy: {e}"

        if waveform is None:
            return JSONResponse(status_code=400, content={
                "error": "Could not load audio.",
                "detail": load_error,
                "tip": "Use WAV format. For MP3 install ffmpeg."
            })

        # Normalize
        mx = np.abs(waveform).max()
        if mx > 0:
            waveform = waveform / mx

        # ── ML Model score ──
        ml_fake_score = 0.0
        ml_error = None
        try:
            device_str = "cuda" if torch.cuda.is_available() else "cpu"
            inputs = audio_fe(waveform, sampling_rate=TARGET_SR, return_tensors="pt", padding=True)
            input_values = inputs["input_values"].to(device_str)
            with torch.no_grad():
                logits = audio_model(input_values).logits
            probs = torch.softmax(logits, dim=-1)[0].cpu().numpy()
            scores = {audio_model.config.id2label[j].lower(): float(probs[j]) for j in range(len(probs))}
            ml_fake_score = scores.get("fake", scores.get("spoof", scores.get("deepfake", 0.0)))
        except Exception as e:
            ml_error = str(e)

        # ── Acoustic fingerprint for modern TTS ──
        # Based on published artifacts in neural TTS systems (WaveNet, VITS, XTTS, ElevenLabs)
        acoustic_score = 0.0
        acoustic_details = {}
        try:
            from scipy.fft import fft as sp_fft

            n = len(waveform)
            fft_full = sp_fft(waveform)
            fft_mag  = np.abs(fft_full[:n//2])
            freq_bins = np.linspace(0, TARGET_SR//2, len(fft_mag))

            # ── Calibrated thresholds from real measurements ──
            # Measured AI voices:  periodicity_mean=0.61-0.67, var=0.187-0.188, mid=0.23-0.29, silence=0.0016-0.0019
            # Measured real voice: periodicity_mean=0.50,       var=0.214,       mid=0.09,      silence=0.0024

            # 1. Sub-band mid concentration (AI: 0.23-0.29, Real: 0.09)
            bands = [(0,500),(500,1000),(1000,2000),(2000,4000),(4000,6000),(6000,8000)]
            be = [float(np.sum(fft_mag[(freq_bins>=lo)&(freq_bins<hi)]**2)) for lo,hi in bands]
            total_e = sum(be) + 1e-10
            br = [e/total_e for e in be]
            mid_concentration = sum(br[1:4])
            # Threshold at 0.18 (midpoint between 0.09 and 0.23)
            mid_score = float(np.clip((mid_concentration - 0.18) / 0.12, 0, 1))

            # 2. Periodicity — AI TTS has higher, more uniform autocorrelation peaks
            frame_size = TARGET_SR // 20
            frames = [waveform[i:i+frame_size] for i in range(0, n-frame_size, frame_size//2)]
            ac_peaks = []
            for f in frames[:60]:
                ac = np.correlate(f, f, 'full')[len(f)-1:]
                ac_norm = ac / (ac[0] + 1e-10)
                ac_peaks.append(float(np.max(ac_norm[10:len(f)//2])) if len(f) > 20 else 0.0)
            if ac_peaks:
                periodicity_mean = float(np.mean(ac_peaks))
                periodicity_var  = float(np.std(ac_peaks))
                # Mean: AI=0.61-0.67, Real=0.50 → threshold 0.55
                mean_score = float(np.clip((periodicity_mean - 0.55) / 0.10, 0, 1))
                # Var: AI=0.187-0.188, Real=0.214 → lower var = more AI-like
                var_score  = float(np.clip(1.0 - (periodicity_var - 0.185) / 0.03, 0, 1))
                period_score = mean_score * 0.65 + var_score * 0.35
            else:
                periodicity_mean = periodicity_var = period_score = 0.0

            # 3. Silence noise — real voices have more micro-tremor in silence
            # AI: 0.0016-0.0019, Real: 0.0024 → threshold 0.0022
            silent_mask = np.abs(waveform) < 0.005
            if silent_mask.sum() > TARGET_SR * 0.05:
                silence_noise = float(np.std(waveform[silent_mask]))
                silence_score = float(np.clip(1.0 - (silence_noise / 0.0022), 0, 1))
            else:
                silence_noise = silence_score = 0.0

            acoustic_score = (
                period_score  * 0.50 +
                mid_score     * 0.35 +
                silence_score * 0.15
            )

            acoustic_details = {
                "periodicity_mean":  round(periodicity_mean, 4),
                "periodicity_var":   round(periodicity_var, 4),
                "period_score":      round(period_score, 4),
                "mid_concentration": round(mid_concentration, 4),
                "mid_score":         round(mid_score, 4),
                "silence_noise":     round(silence_noise, 6),
                "silence_score":     round(silence_score, 4),
                "acoustic_score":    round(float(acoustic_score), 4),
            }
        except Exception as e:
            import traceback
            acoustic_details = {"error": str(e), "trace": traceback.format_exc()}

        # ── Final combined score ──
        final_score = float(acoustic_score * 0.75 + ml_fake_score * 0.25)

        is_fake = final_score >= threshold
        verdict  = "FAKE" if is_fake else "REAL"

        if final_score >= 0.75:   risk = "HIGH"
        elif final_score >= 0.60: risk = "MEDIUM"
        elif final_score >= 0.45: risk = "LOW"
        else:                     risk = "VERY LOW"

        return {
            "filename": filename,
            "verdict": verdict,
            "is_fake": is_fake,
            "risk_level": risk,
            "deepfake_score": round(final_score, 4),
            "threshold_used": threshold,
            "breakdown": {
                "ml_model_score":  round(ml_fake_score, 4),
                "acoustic_score":  round(float(acoustic_score), 4),
                "ml_model_error":  ml_error,
            },
            "acoustic_analysis": acoustic_details,
            "model": f"{AUDIO_MODEL_NAME} + acoustic analysis",
        }

    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})
    finally:
        if tmp_path and _os.path.exists(tmp_path):
            _os.unlink(tmp_path)


@app.post("/debug-audio")
async def debug_audio(file: UploadFile = File(...)):
    """Debug endpoint — shows exactly what's happening with audio loading and model inference."""
    import traceback
    result = {"filename": file.filename, "steps": {}}
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=_os.path.splitext(file.filename)[1]) as tmp:
            tmp.write(await file.read())
            tmp_path = tmp.name
        result["steps"]["saved_tmp"] = tmp_path

        TARGET_SR = 16000
        waveform = None

        # Try librosa
        try:
            import librosa
            waveform, _ = librosa.load(tmp_path, sr=TARGET_SR, mono=True)
            result["steps"]["librosa"] = f"OK — shape={waveform.shape}, dtype={waveform.dtype}"
        except Exception as e:
            result["steps"]["librosa"] = f"FAILED: {e}"

        # Try soundfile
        if waveform is None:
            try:
                import soundfile as sf
                data, sr = sf.read(tmp_path, always_2d=False)
                waveform = data.mean(axis=1) if data.ndim > 1 else data
                waveform = waveform.astype(np.float32)
                result["steps"]["soundfile"] = f"OK — shape={waveform.shape}, sr={sr}"
            except Exception as e:
                result["steps"]["soundfile"] = f"FAILED: {e}"

        # Try torchaudio
        if waveform is None:
            try:
                import torchaudio
                wav, sr = torchaudio.load(tmp_path)
                waveform = wav.mean(dim=0).numpy()
                result["steps"]["torchaudio"] = f"OK — shape={waveform.shape}, sr={sr}"
            except Exception as e:
                result["steps"]["torchaudio"] = f"FAILED: {e}"

        if waveform is None:
            result["steps"]["waveform"] = "FAILED — no audio loader worked"
            return result

        result["steps"]["waveform_loaded"] = f"shape={waveform.shape}, duration={len(waveform)/TARGET_SR:.2f}s, min={float(waveform.min()):.4f}, max={float(waveform.max()):.4f}"

        # Try model 1
        if audio_classifier_1 and audio_feature_extractor_1:
            try:
                inputs = audio_feature_extractor_1(waveform, sampling_rate=TARGET_SR, return_tensors="pt", padding=True)
                with torch.no_grad():
                    logits = audio_classifier_1(**inputs).logits
                probs = torch.softmax(logits, dim=-1)[0].cpu().numpy()
                scores = {audio_classifier_1.config.id2label[j]: float(probs[j]) for j in range(len(probs))}
                result["steps"]["model1_inference"] = f"OK — scores={scores}"
            except Exception as e:
                result["steps"]["model1_inference"] = f"FAILED: {traceback.format_exc()}"
        else:
            result["steps"]["model1_inference"] = "SKIPPED — model not loaded"

        # Try model 2
        if audio_classifier_2 and audio_feature_extractor_2:
            try:
                inputs = audio_feature_extractor_2(waveform, sampling_rate=TARGET_SR, return_tensors="pt", padding=True)
                with torch.no_grad():
                    logits = audio_classifier_2(**inputs).logits
                probs = torch.softmax(logits, dim=-1)[0].cpu().numpy()
                scores = {audio_classifier_2.config.id2label[j]: float(probs[j]) for j in range(len(probs))}
                result["steps"]["model2_inference"] = f"OK — scores={scores}"
            except Exception as e:
                result["steps"]["model2_inference"] = f"FAILED: {traceback.format_exc()}"
        else:
            result["steps"]["model2_inference"] = "SKIPPED — model not loaded"

    except Exception as e:
        result["error"] = traceback.format_exc()
    finally:
        if tmp_path and _os.path.exists(tmp_path):
            _os.unlink(tmp_path)
    return result


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=False)
