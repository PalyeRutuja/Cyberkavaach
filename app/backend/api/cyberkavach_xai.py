import logging
from typing import Any

import numpy as np
import shap


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("cyberkavach_xai")


class StaticLabelEncoder:
    def __init__(self, classes: list[str]):
        self.classes_ = np.array(classes, dtype=object)


class TextInferenceAdapter:
    def __init__(self, vectorizer: Any, model: Any):
        self.vectorizer = vectorizer
        self.model = model

    def _transform(self, texts: list[str]):
        return self.vectorizer.transform(texts)

    def predict(self, texts: list[str]):
        return self.model.predict(self._transform(texts))

    def predict_proba(self, texts: list[str]):
        if not hasattr(self.model, "predict_proba"):
            raise AttributeError("Underlying model does not support predict_proba")
        return self.model.predict_proba(self._transform(texts))

    def decision_function(self, texts: list[str]):
        if not hasattr(self.model, "decision_function"):
            raise AttributeError("Underlying model does not support decision_function")
        return self.model.decision_function(self._transform(texts))


class ChameleonXAI:
    def __init__(self, model: Any, encoder: Any, max_evals: int = 100):
        self.model = model
        self.classes = encoder.classes_
        self.explainer = None
        self.mode = "proba"
        self.max_evals = max_evals
        base_model = getattr(model, "model", model)

        try:
            if hasattr(base_model, "predict_proba"):
                self.pred_fn = model.predict_proba
                self.mode = "proba"
            elif hasattr(base_model, "decision_function"):
                self.pred_fn = model.decision_function
                self.mode = "margin"
            else:
                raise AttributeError("Model has neither predict_proba nor decision_function")

            def f(x):
                return self.pred_fn(x)

            masker = shap.maskers.Text(tokenizer=r"\W+")
            self.explainer = shap.Explainer(f, masker)
            logger.info("XAI Engine (SHAP text): Initialized in %s mode.", self.mode)
        except Exception as exc:
            logger.warning("XAI Init Failed: %s", exc)

    def explain(self, text: str):
        if not self.explainer:
            return None

        try:
            shap_values = self.explainer([text], max_evals=self.max_evals)

            if self.mode == "proba":
                scores = self.model.predict_proba([text])[0]
                pred_index = int(np.argmax(scores))
            else:
                scores = self.model.decision_function([text])
                if np.ndim(scores) == 1:
                    pred_index = 1 if scores[0] > 0 else 0
                else:
                    pred_index = int(np.argmax(scores[0]))

            target_class = self.classes[pred_index]

            if self.mode == "margin" and len(shap_values.values.shape) == 2:
                token_values = shap_values.values[0]
                if pred_index == 0:
                    token_values = -token_values
            else:
                token_values = shap_values.values[0, :, pred_index]

            token_names = shap_values.data[0]
            explanation_data = []
            for word, score in zip(token_names, token_values):
                if word.strip() and abs(score) > 0.01:
                    explanation_data.append(
                        {
                            "feature": word.strip(),
                            "impact": float(f"{score:.4f}"),
                            "type": "RISK_FACTOR" if score > 0 else "MITIGATING_FACTOR",
                        }
                    )

            explanation_data.sort(key=lambda item: abs(item["impact"]), reverse=True)
            return {
                "target_class": str(target_class),
                "contributors": explanation_data,
            }
        except Exception as exc:
            logger.error("SHAP Explanation Error: %s", exc)
            return None


class TabularXAI:
    def __init__(
        self,
        model: Any,
        feature_names: list[str],
        class_names: list[str] | None = None,
    ):
        self.model = model
        self.feature_names = feature_names
        raw_classes = class_names or list(getattr(model, "classes_", []))
        self.classes = np.array(raw_classes, dtype=object)
        self.explainer = None

        try:
            self.explainer = shap.TreeExplainer(model)
            logger.info("XAI Engine (SHAP tabular): Initialized.")
        except Exception as exc:
            logger.warning("Tabular XAI Init Failed: %s", exc)

    def _normalize_sample(self, sample: Any) -> np.ndarray:
        if isinstance(sample, dict):
            row = [float(sample[name]) for name in self.feature_names]
            return np.asarray([row], dtype=float)
        if hasattr(sample, "iloc") and hasattr(sample, "columns"):
            row = [float(sample.iloc[0][name]) for name in self.feature_names]
            return np.asarray([row], dtype=float)

        values = np.asarray(sample, dtype=float)
        if values.ndim == 1:
            values = values.reshape(1, -1)
        return values

    def _resolve_pred_index(self, sample: np.ndarray) -> int:
        if hasattr(self.model, "predict_proba"):
            probabilities = self.model.predict_proba(sample)[0]
            return int(np.argmax(probabilities))

        prediction = self.model.predict(sample)[0]
        if self.classes.size:
            matches = np.where(self.classes == prediction)[0]
            if matches.size:
                return int(matches[0])

        return int(prediction)

    def _resolve_shap_vector(self, shap_values: Any, pred_index: int) -> np.ndarray:
        if isinstance(shap_values, list):
            return np.asarray(shap_values[pred_index])[0]

        values = np.asarray(shap_values)
        if values.ndim == 3:
            if values.shape[0] == 1:
                return values[0, :, pred_index]
            return values[pred_index, 0, :]
        if values.ndim == 2:
            return values[0]
        return values

    def explain(self, sample: Any):
        if not self.explainer:
            return None

        try:
            normalized = self._normalize_sample(sample)
            pred_index = self._resolve_pred_index(normalized)
            target_class = self.classes[pred_index] if self.classes.size else str(pred_index)
            shap_values = self.explainer.shap_values(normalized)
            feature_impacts = self._resolve_shap_vector(shap_values, pred_index)

            explanation_data = []
            for feature_name, feature_value, impact in zip(
                self.feature_names,
                normalized[0].tolist(),
                feature_impacts.tolist(),
            ):
                if abs(impact) > 0.0001:
                    explanation_data.append(
                        {
                            "feature": feature_name,
                            "feature_value": float(feature_value),
                            "impact": float(f"{impact:.4f}"),
                            "type": "RISK_FACTOR" if impact > 0 else "MITIGATING_FACTOR",
                        }
                    )

            explanation_data.sort(key=lambda item: abs(item["impact"]), reverse=True)
            return {
                "target_class": str(target_class),
                "contributors": explanation_data[:10],
            }
        except Exception as exc:
            logger.error("Tabular SHAP Explanation Error: %s", exc)
            return None
