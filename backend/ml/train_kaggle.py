"""
Train XGBoost (class-weighted), LogisticRegression, Trivial All-Negative, and Isolation Forest
on the Kaggle Healthcare Provider Fraud Detection dataset in backend/data/kaggle/.
Outputs real measured metrics (hold-out + 5-fold CV + confusion matrix) to ml/artifacts/.
"""

import json
import sys
from pathlib import Path

import joblib
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.ai.features import FEATURE_NAMES  # noqa: E402

KAGGLE_DIR = BACKEND_ROOT / "data" / "kaggle"
ARTIFACTS_DIR = BACKEND_ROOT / "ml" / "artifacts"


def load_all_kaggle_csvs() -> dict:
    """Load all 8 Kaggle CSVs, verify row counts, and confirm Test-* has no labels."""
    files = {
        "train_labels": "Train-1542865627584.csv",
        "train_beneficiary": "Train_Beneficiarydata-1542865627584.csv",
        "train_inpatient": "Train_Inpatientdata-1542865627584.csv",
        "train_outpatient": "Train_Outpatientdata-1542865627584.csv",
        "test_providers": "Test-1542969243754.csv",
        "test_beneficiary": "Test_Beneficiarydata-1542969243754.csv",
        "test_inpatient": "Test_Inpatientdata-1542969243754.csv",
        "test_outpatient": "Test_Outpatientdata-1542969243754.csv",
    }
    loaded = {}
    row_counts = {}
    for key, fname in files.items():
        df = pd.read_csv(KAGGLE_DIR / fname)
        loaded[key] = df
        row_counts[fname] = int(len(df))
    assert "PotentialFraud" not in loaded["test_providers"].columns, "Test labels must not exist"
    loaded["row_counts"] = row_counts
    return loaded


def build_provider_features(
    labels_df: pd.DataFrame, inpatient_df: pd.DataFrame, outpatient_df: pd.DataFrame
) -> pd.DataFrame:
    inpatient = inpatient_df.copy()
    outpatient = outpatient_df.copy()

    for df in (inpatient, outpatient):
        df["ClaimStartDt"] = pd.to_datetime(df["ClaimStartDt"], errors="coerce")
        df["ClaimEndDt"] = pd.to_datetime(df["ClaimEndDt"], errors="coerce")
        df["stay_days"] = (df["ClaimEndDt"] - df["ClaimStartDt"]).dt.days.clip(lower=0).fillna(0)

    cols = [
        "Provider",
        "BeneID",
        "ClaimID",
        "ClaimStartDt",
        "InscClaimAmtReimbursed",
        "ClmDiagnosisCode_1",
        "stay_days",
    ]
    all_claims = pd.concat([inpatient[cols], outpatient[cols]], ignore_index=True)
    global_median = float(all_claims["InscClaimAmtReimbursed"].median()) or 1.0
    all_claims["reimb_ratio"] = all_claims["InscClaimAmtReimbursed"] / global_median

    all_claims["dup_key"] = (
        all_claims["BeneID"].astype(str)
        + "|"
        + all_claims["ClaimStartDt"].astype(str)
        + "|"
        + all_claims["ClmDiagnosisCode_1"].astype(str)
    )
    dup_counts = all_claims.groupby(["Provider", "dup_key"])["ClaimID"].transform("count")
    all_claims["is_dup"] = (dup_counts > 1).astype(float)

    grouped = all_claims.groupby("Provider")
    feat_df = pd.DataFrame(index=grouped.groups.keys())
    feat_df.index.name = "Provider"
    feat_df["claim_count"] = grouped["ClaimID"].count().astype(float)
    feat_df["mean_reimbursement_ratio"] = grouped["reimb_ratio"].mean()
    feat_df["max_reimbursement_ratio"] = grouped["reimb_ratio"].max()
    feat_df["mean_inpatient_stay"] = grouped["stay_days"].mean()

    dx_counts = all_claims.groupby(["Provider", "ClmDiagnosisCode_1"])["ClaimID"].count()
    dx_shares = dx_counts / dx_counts.groupby(level=0).transform("sum")
    hhi = (dx_shares**2).groupby(level=0).sum()
    feat_df["procedure_concentration_herfindahl"] = hhi.reindex(feat_df.index).fillna(0.0)

    feat_df["unique_patient_ratio"] = grouped["BeneID"].nunique() / feat_df["claim_count"]
    feat_df["duplicate_claim_rate"] = grouped["is_dup"].mean()

    merged = labels_df.merge(feat_df, on="Provider", how="inner")
    merged["target"] = (merged["PotentialFraud"] == "Yes").astype(int)
    return merged


def _eval_binary(y_true, probs, preds) -> dict:
    tn, fp, fn, tp = confusion_matrix(y_true, preds).ravel()
    return {
        "roc_auc": round(float(roc_auc_score(y_true, probs)), 4),
        "pr_auc": round(float(average_precision_score(y_true, probs)), 4),
        "precision": round(float(precision_score(y_true, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_true, preds, zero_division=0)), 4),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
    }


def train() -> dict:
    loaded = load_all_kaggle_csvs()
    df = build_provider_features(
        loaded["train_labels"], loaded["train_inpatient"], loaded["train_outpatient"]
    )
    X = df[FEATURE_NAMES].fillna(0.0).values
    y = df["target"].values

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    neg_count = int((y_train == 0).sum())
    pos_count = max(1, int((y_train == 1).sum()))
    scale_pos_weight = neg_count / pos_count

    xgb = XGBClassifier(
        max_depth=4,
        learning_rate=0.05,
        n_estimators=150,
        subsample=0.8,
        scale_pos_weight=scale_pos_weight,
        random_state=42,
        eval_metric="logloss",
    )
    xgb.fit(X_train, y_train)
    xgb_probs = xgb.predict_proba(X_test)[:, 1]
    xgb_preds = (xgb_probs >= 0.5).astype(int)

    # 5-fold Stratified CV ROC-AUC on training set
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_auc = cross_val_score(xgb, X_train, y_train, cv=cv, scoring="roc_auc")

    # Simple Logistic Regression baseline (scaler fit on train only)
    logreg = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("clf", LogisticRegression(class_weight="balanced", random_state=42, max_iter=1000)),
        ]
    )
    logreg.fit(X_train, y_train)
    lr_probs = logreg.predict_proba(X_test)[:, 1]
    lr_preds = (lr_probs >= 0.5).astype(int)

    # Trivial all-negative baseline
    trivial_probs = [0.0] * len(y_test)
    trivial_preds = [0] * len(y_test)

    # Isolation Forest baseline
    contamination = float(y_train.mean())
    iso = IsolationForest(contamination=contamination, random_state=42)
    iso.fit(X_train)
    iso_scores = -iso.decision_function(X_test)
    iso_preds = (iso.predict(X_test) == -1).astype(int)

    metrics = {
        "dataset": "Kaggle Healthcare Provider Fraud Detection (rohitrox)",
        "caveat": "Trained on US Medicare provider claims; KP Sehat Card ML scores are indicative only.",
        "csv_row_counts": loaded["row_counts"],
        "total_providers": int(len(df)),
        "train_providers": int(len(X_train)),
        "test_providers": int(len(X_test)),
        "positive_rate_train": round(float(y_train.mean()), 4),
        "positive_rate_test": round(float(y_test.mean()), 4),
        "xgboost": {
            **_eval_binary(y_test, xgb_probs, xgb_preds),
            "scale_pos_weight": round(float(scale_pos_weight), 4),
            "cv5_roc_auc_mean": round(float(cv_auc.mean()), 4),
            "cv5_roc_auc_std": round(float(cv_auc.std()), 4),
        },
        "logistic_regression_baseline": _eval_binary(y_test, lr_probs, lr_preds),
        "trivial_all_negative_baseline": _eval_binary(y_test, trivial_probs, trivial_preds),
        "isolation_forest_baseline": _eval_binary(y_test, iso_scores, iso_preds),
    }

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(xgb, ARTIFACTS_DIR / "model.joblib")
    with open(ARTIFACTS_DIR / "features.json", "w", encoding="utf-8") as f:
        json.dump(FEATURE_NAMES, f, indent=2)
    with open(ARTIFACTS_DIR / "metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    return metrics


if __name__ == "__main__":
    result = train()
    print(json.dumps(result, indent=2))
