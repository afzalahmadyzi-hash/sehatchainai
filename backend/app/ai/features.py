from collections import Counter
from datetime import datetime
from statistics import median
from typing import Dict, List

from sqlalchemy.orm import Session

from app.models.entities import Claim, Package

FEATURE_NAMES: List[str] = [
    "claim_count",
    "mean_reimbursement_ratio",
    "max_reimbursement_ratio",
    "mean_inpatient_stay",
    "procedure_concentration_herfindahl",
    "unique_patient_ratio",
    "duplicate_claim_rate",
]


def compute_hospital_features(hospital_id: str, db: Session) -> Dict[str, float]:
    """
    Compute the 7 provider-level behavioral features from SQLite claims
    in the exact same schema as ml/train_kaggle.py.
    """
    claims = db.query(Claim).filter(Claim.hospital_id == hospital_id).all()
    if not claims:
        return {name: 0.0 for name in FEATURE_NAMES}

    packages = {p.code: p.rate_pkr for p in db.query(Package).all()}
    med_rate = median(packages.values()) if packages else 50000.0

    claim_count = len(claims)
    ratios = [
        c.claim_amount_pkr / max(1.0, float(packages.get(c.package_code, med_rate))) for c in claims
    ]

    stays = []
    for c in claims:
        try:
            d1 = datetime.strptime(c.admit_date, "%Y-%m-%d").date()
            d2 = datetime.strptime(c.discharge_date, "%Y-%m-%d").date()
            stays.append(max(0, (d2 - d1).days))
        except Exception:
            stays.append(1)

    # Herfindahl-Hirschman Index across package codes
    pkg_counts = Counter(c.package_code for c in claims)
    hhi = sum((cnt / claim_count) ** 2 for cnt in pkg_counts.values())

    unique_patients = len({c.patient_ref for c in claims})
    unique_patient_ratio = unique_patients / claim_count

    # Duplicate claim rate: proportion of claims sharing (patient_ref, admit_date, diagnosis_code)
    keys = [(c.patient_ref, c.admit_date, c.diagnosis_code) for c in claims]
    key_counts = Counter(keys)
    dup_claims = sum(cnt for cnt in key_counts.values() if cnt > 1)
    duplicate_claim_rate = dup_claims / claim_count

    return {
        "claim_count": float(claim_count),
        "mean_reimbursement_ratio": round(sum(ratios) / claim_count, 4),
        "max_reimbursement_ratio": round(max(ratios), 4),
        "mean_inpatient_stay": round(sum(stays) / claim_count, 4),
        "procedure_concentration_herfindahl": round(hhi, 4),
        "unique_patient_ratio": round(unique_patient_ratio, 4),
        "duplicate_claim_rate": round(duplicate_claim_rate, 4),
    }
