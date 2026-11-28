from dataclasses import asdict, dataclass
from datetime import datetime, timedelta
from statistics import median
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.models.entities import Claim, Hospital, Package

MAJOR_SURGICAL_PACKAGES = {101, 102, 103, 106, 107, 109, 112, 113}
FAMILY_ANNUAL_LIMIT_PKR = 1_000_000


@dataclass
class Finding:
    code: str
    title: str
    category: str  # hospital | duplicate | billing | clinical | pattern
    weight: int
    severity: str  # LOW | MEDIUM | HIGH | CRITICAL
    evidence: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _stay_days(admit_date: str, discharge_date: str) -> int:
    admit = datetime.strptime(admit_date, "%Y-%m-%d").date()
    discharge = datetime.strptime(discharge_date, "%Y-%m-%d").date()
    return max(0, (discharge - admit).days)


def rule_hospital_unregistered(hospital: Hospital) -> Finding | None:
    if hospital.registration_status != "ACTIVE":
        return Finding(
            code="HOSPITAL_UNREGISTERED",
            title="Unregistered or Suspended Hospital",
            category="hospital",
            weight=40,
            severity="CRITICAL",
            evidence={
                "hospital_id": hospital.id,
                "wallet_address": hospital.wallet_address,
                "status": hospital.registration_status,
            },
        )
    return None


def rule_overlapping_admission(claim: Claim, db: Session) -> Finding | None:
    others = (
        db.query(Claim)
        .filter(
            Claim.patient_ref == claim.patient_ref,
            Claim.claim_id != claim.claim_id,
            Claim.hospital_id != claim.hospital_id,
        )
        .all()
    )
    c_admit = datetime.strptime(claim.admit_date, "%Y-%m-%d").date()
    c_dis = datetime.strptime(claim.discharge_date, "%Y-%m-%d").date()
    for other in others:
        o_admit = datetime.strptime(other.admit_date, "%Y-%m-%d").date()
        o_dis = datetime.strptime(other.discharge_date, "%Y-%m-%d").date()
        if c_admit <= o_dis and c_dis >= o_admit:
            overlap_start = max(c_admit, o_admit)
            overlap_end = min(c_dis, o_dis)
            overlap_days = (overlap_end - overlap_start).days + 1
            return Finding(
                code="OVERLAPPING_ADMISSION",
                title="Overlapping Inpatient Admission Across Hospitals",
                category="duplicate",
                weight=35,
                severity="HIGH",
                evidence={
                    "conflicting_claim_ref": other.claim_ref,
                    "conflicting_hospital_id": other.hospital_id,
                    "overlap_days": overlap_days,
                },
            )
    return None


def rule_exact_duplicate_claim(claim: Claim, db: Session) -> Finding | None:
    dup = (
        db.query(Claim)
        .filter(
            Claim.patient_ref == claim.patient_ref,
            Claim.package_code == claim.package_code,
            Claim.admit_date == claim.admit_date,
            Claim.claim_id != claim.claim_id,
        )
        .first()
    )
    if dup:
        return Finding(
            code="EXACT_DUPLICATE_CLAIM",
            title="Duplicate Claim for Same Patient, Package, and Admit Date",
            category="duplicate",
            weight=35,
            severity="HIGH",
            evidence={
                "original_claim_ref": dup.claim_ref,
                "patient_ref": claim.patient_ref[:16] + "...",
                "admit_date": claim.admit_date,
                "package_code": claim.package_code,
            },
        )
    return None


def rule_family_annual_limit(claim: Claim, db: Session) -> Finding | None:
    year_prefix = claim.admit_date[:4]
    family_claims = (
        db.query(Claim)
        .filter(
            Claim.family_ref == claim.family_ref,
            Claim.admit_date.like(f"{year_prefix}-%"),
            Claim.status != 4,  # exclude rejected
        )
        .all()
    )
    cumulative = sum(c.claim_amount_pkr for c in family_claims)
    if all(c.claim_id != claim.claim_id for c in family_claims):
        cumulative += claim.claim_amount_pkr
    if cumulative > FAMILY_ANNUAL_LIMIT_PKR:
        return Finding(
            code="FAMILY_ANNUAL_LIMIT_EXCEEDED",
            title="Family Annual Sehat Card Limit Exceeded",
            category="billing",
            weight=30,
            severity="HIGH",
            evidence={
                "family_ref": claim.family_ref[:16] + "...",
                "cumulative_pkr": cumulative,
                "annual_limit_pkr": FAMILY_ANNUAL_LIMIT_PKR,
                "excess_pkr": cumulative - FAMILY_ANNUAL_LIMIT_PKR,
            },
        )
    return None


def rule_disproportionate_short_stay(claim: Claim, package: Package) -> Finding | None:
    if claim.package_code not in MAJOR_SURGICAL_PACKAGES:
        return None
    duration = _stay_days(claim.admit_date, claim.discharge_date)
    pct = claim.claim_amount_pkr / max(1, package.rate_pkr)
    if pct > 0.90 and duration <= 1:
        return Finding(
            code="DISPROPORTIONATE_SHORT_STAY",
            title="High-Cost Surgical Claim with Minimal Inpatient Stay",
            category="billing",
            weight=15,
            severity="MEDIUM",
            evidence={
                "claim_amount_pkr": claim.claim_amount_pkr,
                "package_rate_pkr": package.rate_pkr,
                "duration_days": duration,
                "pct_of_ceiling": round(pct * 100, 1),
            },
        )
    return None


def rule_icd10_package_mismatch(claim: Claim, package: Package) -> Finding | None:
    allowed = package.allowed_icd_codes or [package.icd_code]
    dx = claim.diagnosis_code.strip().upper()
    allowed_upper = [a.upper() for a in allowed]
    matches = any(dx == a or dx.startswith(a.split(".")[0]) for a in allowed_upper)
    if not matches:
        return Finding(
            code="ICD10_PACKAGE_MISMATCH",
            title="Diagnosis ICD-10 Code Incompatible with Package",
            category="clinical",
            weight=25,
            severity="HIGH",
            evidence={
                "diagnosis_code": claim.diagnosis_code,
                "package_code": claim.package_code,
                "allowed_icd_prefixes": allowed_upper,
            },
        )
    return None


def rule_stay_duration_anomaly(claim: Claim, package: Package) -> Finding | None:
    duration = _stay_days(claim.admit_date, claim.discharge_date)
    expected = max(1, package.expected_stay_days)
    ratio = duration / expected
    if duration > 2 * expected or (expected >= 3 and ratio < 0.3):
        return Finding(
            code="STAY_DURATION_ANOMALY",
            title="Inpatient Stay Duration Deviates from Clinical Benchmark",
            category="clinical",
            weight=15,
            severity="MEDIUM",
            evidence={
                "duration_days": duration,
                "expected_stay_days": expected,
                "variance_ratio": round(ratio, 2),
            },
        )
    return None


def rule_hospital_volume_spike(claim: Claim, db: Session) -> Finding | None:
    ref_date = datetime.strptime(claim.admit_date, "%Y-%m-%d").date()
    d7 = (ref_date - timedelta(days=7)).isoformat()
    d30 = (ref_date - timedelta(days=30)).isoformat()

    recent_7d = (
        db.query(Claim)
        .filter(
            Claim.hospital_id == claim.hospital_id,
            Claim.package_code == claim.package_code,
            Claim.admit_date >= d7,
            Claim.admit_date <= claim.admit_date,
        )
        .count()
    )
    past_30d_rows = (
        db.query(Claim.admit_date)
        .filter(
            Claim.hospital_id == claim.hospital_id,
            Claim.package_code == claim.package_code,
            Claim.admit_date >= d30,
            Claim.admit_date < d7,
        )
        .all()
    )
    daily_counts: Dict[str, int] = {}
    for (admit_d,) in past_30d_rows:
        daily_counts[admit_d] = daily_counts.get(admit_d, 0) + 1
    med_daily = median(daily_counts.values()) if daily_counts else 0.0
    baseline_7d = max(1.0, med_daily * 7.0)
    spike_ratio = recent_7d / baseline_7d
    if recent_7d >= 5 and spike_ratio > 3.0:
        return Finding(
            code="HOSPITAL_VOLUME_SPIKE",
            title="Sudden Hospital Package Volume Spike",
            category="pattern",
            weight=25,
            severity="HIGH",
            evidence={
                "recent_7d_count": recent_7d,
                "rolling_30d_median": round(med_daily, 2),
                "spike_ratio": round(spike_ratio, 2),
            },
        )
    return None


def evaluate_all_rules(
    claim: Claim, package: Package, hospital: Hospital, db: Session
) -> List[Finding]:
    checks = [
        rule_hospital_unregistered(hospital),
        rule_overlapping_admission(claim, db),
        rule_exact_duplicate_claim(claim, db),
        rule_family_annual_limit(claim, db),
        rule_disproportionate_short_stay(claim, package),
        rule_icd10_package_mismatch(claim, package),
        rule_stay_duration_anomaly(claim, package),
        rule_hospital_volume_spike(claim, db),
    ]
    return [f for f in checks if f is not None]
