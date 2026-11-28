import json
from pathlib import Path

from app.ai.explainer import generate_bilingual_summary
from app.ai.features import compute_hospital_features
from app.ai.ml_model import evaluate_ml_pattern
from app.ai.rules import (
    Finding,
    evaluate_all_rules,
    rule_exact_duplicate_claim,
)
from app.ai.scoring import aggregate_risk_score
from app.models.entities import Claim, Hospital, Package
from data.generate_kp import generate_kp_dataset, load_synthetic_into_db
from tests.conftest import TestingSessionLocal


def test_scoring_category_max_and_cap():
    # Boundary matrix: 0/29 LOW, 30/59 MEDIUM, 60/79 HIGH, 80/100 CRITICAL
    for w, exp_level in [
        (0, "LOW"),
        (29, "LOW"),
        (30, "MEDIUM"),
        (59, "MEDIUM"),
        (60, "HIGH"),
        (79, "HIGH"),
        (80, "CRITICAL"),
        (100, "CRITICAL"),
    ]:
        f = [Finding("T", "Test", "billing", w, exp_level, {})] if w > 0 else []
        score, lvl, _, _ = aggregate_risk_score(f)
        assert score == w and lvl == exp_level
    findings = [
        Finding("F1", "Billing 1", "billing", 30, "HIGH", {}),
        Finding("F2", "Billing 2", "billing", 15, "MEDIUM", {}),
        Finding("F3", "Hospital", "hospital", 40, "CRITICAL", {}),
        Finding("F4", "Duplicate", "duplicate", 35, "HIGH", {}),
        Finding("F5", "Clinical", "clinical", 25, "HIGH", {}),
    ]
    score, level, breakdown, action = aggregate_risk_score(findings)
    # billing takes max(30, 15)=30, sum = 30+40+35+25 = 130 -> capped at 100
    assert breakdown["billing"] == 30
    assert score == 100
    assert level == "CRITICAL"
    assert action == "ESCALATE_FOR_AUDIT"


def test_explainer_template_fallback():
    res = generate_bilingual_summary(
        package_name="Appendectomy",
        claimed_pkr=48000,
        risk_score=15,
        risk_level="LOW",
        flags=[],
    )
    assert "Appendectomy" in res["summary_en"]
    assert "صحت کارڈ" in res["summary_ur"]


def test_all_6_fraud_types_on_demo_claims():
    dataset = generate_kp_dataset()
    db = TestingSessionLocal()
    load_synthetic_into_db(db, dataset)

    demo_path = Path(__file__).resolve().parents[1] / "data" / "kp_synthetic" / "demo_claims.json"
    demo_claims = json.loads(demo_path.read_text(encoding="utf-8"))

    # Insert the 9 demo claims into DB (replacing any colliding synthetic claim_ref)
    for dc in demo_claims:
        db.query(Claim).filter(
            (Claim.claim_ref == dc["claim_ref"]) & (Claim.claim_id != dc["claim_id"])
        ).delete()
        if not db.query(Claim).filter(Claim.claim_id == dc["claim_id"]).first():
            db.add(
                Claim(
                    claim_id=dc["claim_id"],
                    claim_ref=dc["claim_ref"],
                    hospital_id=dc["hospital_id"],
                    patient_ref=dc["patient_ref"],
                    family_ref=dc["family_ref"],
                    package_code=dc["package_code"],
                    diagnosis_code=dc["diagnosis_code"],
                    admit_date=dc["admit_date"],
                    discharge_date=dc["discharge_date"],
                    claim_amount_pkr=dc["claim_amount_pkr"],
                    document_hash=dc["document_hash"],
                    status=1,
                    risk_score=0,
                    risk_level="LOW",
                    fingerprint=dc["fingerprint"],
                )
            )
    db.commit()

    # Verify each expected finding triggers on its demo claim
    for dc in demo_claims:
        claim = db.query(Claim).filter(Claim.claim_id == dc["claim_id"]).first()
        pkg = db.query(Package).filter(Package.code == claim.package_code).first()
        hosp = db.query(Hospital).filter(Hospital.id == claim.hospital_id).first()
        findings = evaluate_all_rules(claim, pkg, hosp, db)
        codes = {f.code for f in findings}
        for expected_code in dc["expected_findings"]:
            assert expected_code in codes, f"{dc['demo_id']} missing {expected_code}, got {codes}"

    # Verify exact duplicate rule also triggers when same package+admit_date+patient_ref exists
    d1 = db.query(Claim).filter(Claim.claim_ref == "SC-2026-000101").first()
    dup_clone = Claim(
        claim_id="99999999-0000-0000-0000-000000000001",
        claim_ref="SC-2026-999999",
        hospital_id=d1.hospital_id,
        patient_ref=d1.patient_ref,
        family_ref=d1.family_ref,
        package_code=d1.package_code,
        diagnosis_code=d1.diagnosis_code,
        admit_date=d1.admit_date,
        discharge_date=d1.discharge_date,
        claim_amount_pkr=d1.claim_amount_pkr,
        document_hash=d1.document_hash,
        fingerprint=d1.fingerprint,
    )
    assert rule_exact_duplicate_claim(dup_clone, db) is not None

    # Verify ML feature extraction & prediction runs cleanly
    feats = compute_hospital_features("11111111-1111-1111-1111-111111111111", db)
    assert feats["claim_count"] > 0
    _ = evaluate_ml_pattern("11111111-1111-1111-1111-111111111111", db)
    db.close()
