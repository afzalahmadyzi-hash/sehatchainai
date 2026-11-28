import json
from pathlib import Path
from typing import Dict, Optional

import joblib
import numpy as np
from sqlalchemy.orm import Session

from app.ai.features import FEATURE_NAMES, compute_hospital_features
from app.ai.rules import Finding
from app.core.logging import logger

ARTIFACTS_DIR = Path(__file__).resolve().parents[2] / "ml" / "artifacts"


class ProviderMLModel:
    def __init__(self) -> None:
        self._model = None
        self._feature_names = FEATURE_NAMES
        self._loaded = False

    def _ensure_loaded(self) -> None:
        if self._loaded:
            return
        self._loaded = True
        model_path = ARTIFACTS_DIR / "model.joblib"
        features_path = ARTIFACTS_DIR / "features.json"
        if model_path.exists():
            try:
                self._model = joblib.load(model_path)
                if features_path.exists():
                    with open(features_path, "r", encoding="utf-8") as f:
                        self._feature_names = json.load(f)
            except Exception as exc:
                logger.warning("ml_model_load_failed err=%s", type(exc).__name__)
                self._model = None

    def predict_proba(self, features: Dict[str, float]) -> Optional[float]:
        self._ensure_loaded()
        if self._model is None or features.get("claim_count", 0) == 0:
            return None
        row = np.array([[features.get(name, 0.0) for name in self._feature_names]], dtype=float)
        try:
            prob = float(self._model.predict_proba(row)[0][1])
            return round(prob, 4)
        except Exception as exc:
            logger.warning("ml_predict_failed err=%s", type(exc).__name__)
            return None


provider_ml_model = ProviderMLModel()


def evaluate_ml_pattern(hospital_id: str, db: Session) -> Optional[Finding]:
    features = compute_hospital_features(hospital_id, db)
    prob = provider_ml_model.predict_proba(features)
    if prob is not None and prob > 0.65:
        weight = min(30, max(1, round(prob * 30)))
        return Finding(
            code="ML_PATTERN_ANOMALY",
            title="Provider-Level ML Fraud Pattern Detected",
            category="pattern",
            weight=weight,
            severity="HIGH",
            evidence={
                "ml_probability": prob,
                "feature_vector_summary": features,
                "model_version": "xgboost_kaggle_v1",
            },
        )
    return None
