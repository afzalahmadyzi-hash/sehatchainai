"""
Deterministic Synthetic Data Generator & Loader for SehatChain AI (Seed 42).
Generates 20 KP hospitals, 300 families, 1,200 pseudonymous patients, 500 claims (~10% fraud),
and 9 hand-picked benchmark demo claims in data/kp_synthetic/demo_claims.json.
"""

import hashlib
import json
import random
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
from faker import Faker
from sqlalchemy.orm import Session

# Allow running directly as a script: python data/generate_kp.py
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.db.init import init_db  # noqa: E402
from app.db.seed import DEMO_HOSPITALS, PACKAGES_DATA, seed_database  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.entities import Claim, Hospital, Patient  # noqa: E402
from app.services.fingerprint import (  # noqa: E402
    compute_claim_fingerprint,
    compute_family_ref,
    compute_patient_ref,
)

EXTRA_HOSPITALS: List[Dict[str, str]] = [
    {"id": "55555555-5555-5555-5555-555555555555", "name": "Mardan Medical Complex (MMC)", "district": "Mardan", "wallet_address": "0x9965507d1a55bcc2695c58ba16fb37d819b0a4dc", "registration_status": "ACTIVE"},
    {"id": "66666666-6666-6666-6666-666666666666", "name": "Bacha Khan Medical Complex", "district": "Swabi", "wallet_address": "0x976ea74026e726554db657fa54763abd0c3a0aa9", "registration_status": "ACTIVE"},
    {"id": "77777777-7777-7777-7777-777777777777", "name": "Saidu Teaching Hospital", "district": "Swat", "wallet_address": "0x14dc79964da2c08b23698b3d3cc7ca32193d9955", "registration_status": "ACTIVE"},
    {"id": "88888888-8888-8888-8888-888888888888", "name": "Ayub Teaching Hospital (ATH)", "district": "Abbottabad", "wallet_address": "0x23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f", "registration_status": "ACTIVE"},
    {"id": "99999999-9999-9999-9999-999999999999", "name": "DHQ Hospital Charsadda", "district": "Charsadda", "wallet_address": "0xa0ee7a142d267c1f36714e4a8f75612f20a79720", "registration_status": "ACTIVE"},
    {"id": "aaaaaaaa-1111-1111-1111-111111111111", "name": "DHQ Hospital Nowshera", "district": "Nowshera", "wallet_address": "0xbcd4042de499d14e55001ccbb24a551f3b954096", "registration_status": "ACTIVE"},
    {"id": "bbbbbbbb-1111-1111-1111-111111111111", "name": "Swat Medical Complex", "district": "Swat", "wallet_address": "0x71be63f3384f5fb98995898a86b02fb2426c5788", "registration_status": "ACTIVE"},
    {"id": "cccccccc-1111-1111-1111-111111111111", "name": "Abbottabad International Hospital", "district": "Abbottabad", "wallet_address": "0xfabb0ac9d68b0b445fb7357272ff202c5651694a", "registration_status": "ACTIVE"},
    {"id": "dddddddd-1111-1111-1111-111111111111", "name": "Al-Khidmat Hospital Peshawar", "district": "Peshawar", "wallet_address": "0x1cbd3b2770909d4e10f157cabc84c7264073c9ec", "registration_status": "ACTIVE"},
    {"id": "eeeeeeee-1111-1111-1111-111111111111", "name": "Northwest General Hospital", "district": "Peshawar", "wallet_address": "0xdf3e18d64bc6a983f673ab319ccae4f1a57c7097", "registration_status": "ACTIVE"},
    {"id": "ffffffff-1111-1111-1111-111111111111", "name": "Rehman Medical Institute (RMI)", "district": "Peshawar", "wallet_address": "0xcd3b766ccdd6ae721141f452c550ca635964ce71", "registration_status": "ACTIVE"},
    {"id": "16161616-1616-1616-1616-161616161616", "name": "Al-Shifa Surgical Clinic (Unaccredited)", "district": "Peshawar", "wallet_address": "0x2546bcd3c84621e976d8185a91a922ae77ecec30", "registration_status": "SUSPENDED"},
    {"id": "17171717-1717-1717-1717-171717171717", "name": "Frontier Health Center (Unregistered)", "district": "Mardan", "wallet_address": "0xbda5747bfd65f08deb54cb465eb87d40e51b197e", "registration_status": "SUSPENDED"},
    {"id": "18181818-1818-1818-1818-181818181818", "name": "Malakand Private Clinic (Unregistered)", "district": "Swat", "wallet_address": "0xdd2fd4581271e230360230f9337d5c0430bf44c0", "registration_status": "SUSPENDED"},
    {"id": "19191919-1919-1919-1919-191919191919", "name": "Hazara Poly Clinic (Unregistered)", "district": "Abbottabad", "wallet_address": "0x8626f6940e2eb28930efb4cef49b2d1f2c9c1199", "registration_status": "SUSPENDED"},
    {"id": "20202020-2020-2020-2020-202020202020", "name": "Peshawar Medicare (Suspended License)", "district": "Peshawar", "wallet_address": "0x09db74a253d8f786e245a472c8e3b72818a23d5e", "registration_status": "SUSPENDED"},
]


def _deterministic_uuid(seed_idx: int) -> str:
    return str(uuid.UUID(int=seed_idx, version=4))


def generate_kp_dataset(output_dir: Path | None = None) -> Dict[str, Any]:
    """Generate 20 hospitals, 300 families, 1200 patients, 500 claims, and 9 demo claims."""
    Faker.seed(42)
    random.seed(42)
    np.random.seed(42)

    if output_dir is None:
        output_dir = BACKEND_ROOT / "data" / "kp_synthetic"
    output_dir.mkdir(parents=True, exist_ok=True)

    hospitals = DEMO_HOSPITALS + EXTRA_HOSPITALS
    active_hospitals = [h for h in hospitals if h["registration_status"] == "ACTIVE"]
    suspended_hospitals = [h for h in hospitals if h["registration_status"] == "SUSPENDED"]
    pkg_map = {p["code"]: p for p in PACKAGES_DATA}

    # 300 families, 1,200 patients
    families: List[Dict[str, str]] = []
    patients: List[Dict[str, str]] = []
    for f_idx in range(300):
        fam_cnic = f"17301{10000000 + f_idx:07d}1"
        fam_ref = compute_family_ref(fam_cnic)
        families.append({"family_cnic": fam_cnic, "family_ref": fam_ref})
        for p_idx in range(4):
            pat_cnic = f"17301{20000000 + f_idx * 4 + p_idx:07d}{(p_idx % 9) + 1}"
            pat_ref = compute_patient_ref(pat_cnic)
            patients.append({"patient_ref": pat_ref, "family_ref": fam_ref, "cnic": pat_cnic})

    start_date = date(2026, 8, 1)
    end_date = date(2026, 11, 24)
    total_days = (end_date - start_date).days

    claims: List[Dict[str, Any]] = []

    def make_claim_record(
        idx: int,
        hospital: Dict[str, str],
        patient: Dict[str, str],
        pkg_code: int,
        dx_code: str,
        admit: date,
        discharge: date,
        amount_pkr: int,
        fraud_type: str | None = None,
        status: int = 1,
        risk_score: int = 10,
        risk_level: str = "LOW",
    ) -> Dict[str, Any]:
        cid = _deterministic_uuid(100000 + idx)
        doc_hash = hashlib.sha256(f"doc-{cid}-{idx}".encode("utf-8")).hexdigest()
        admit_str = admit.isoformat()
        discharge_str = discharge.isoformat()
        fp = compute_claim_fingerprint(
            claim_id=cid,
            hospital_id=hospital["id"],
            patient_ref=patient["patient_ref"],
            family_ref=patient["family_ref"],
            package_code=pkg_code,
            diagnosis_code=dx_code,
            admit_date=admit_str,
            discharge_date=discharge_str,
            claim_amount_pkr=amount_pkr,
            document_hash=doc_hash,
        )
        return {
            "claim_id": cid,
            "claim_ref": f"SC-2026-{idx:06d}",
            "hospital_id": hospital["id"],
            "patient_ref": patient["patient_ref"],
            "family_ref": patient["family_ref"],
            "package_code": pkg_code,
            "diagnosis_code": dx_code,
            "procedure_details": f"Synthetic clinical note for {pkg_map[pkg_code]['name']}",
            "admit_date": admit_str,
            "discharge_date": discharge_str,
            "claim_amount_pkr": amount_pkr,
            "document_hash": doc_hash,
            "status": status,
            "risk_score": risk_score,
            "risk_level": risk_level,
            "fingerprint": fp,
            "fraud_type": fraud_type,
        }

    # 1. 450 clean claims
    for i in range(1, 451):
        hosp = random.choice(active_hospitals)
        pat = random.choice(patients)
        pkg_code = random.choice(list(pkg_map.keys()))
        pkg = pkg_map[pkg_code]
        admit = start_date + timedelta(days=random.randint(0, total_days - 5))
        stay = max(1, pkg["expected_stay_days"])
        discharge = admit + timedelta(days=stay)
        amount = int(pkg["rate_pkr"] * random.uniform(0.65, 0.90))
        claims.append(
            make_claim_record(
                idx=i,
                hospital=hosp,
                patient=pat,
                pkg_code=pkg_code,
                dx_code=pkg["icd_code"],
                admit=admit,
                discharge=discharge,
                amount_pkr=amount,
                fraud_type=None,
                status=random.choice([2, 3]),
                risk_score=random.randint(5, 22),
                risk_level="LOW",
            )
        )

    # 2. 50 seeded fraud claims across 6 archetypes
    idx = 451
    # 12 upcoding / short stay
    for _ in range(12):
        hosp = random.choice(active_hospitals)
        pat = random.choice(patients)
        pkg_code = random.choice([101, 102, 103, 106, 109])
        pkg = pkg_map[pkg_code]
        admit = start_date + timedelta(days=random.randint(0, total_days - 2))
        claims.append(
            make_claim_record(
                idx=idx,
                hospital=hosp,
                patient=pat,
                pkg_code=pkg_code,
                dx_code=pkg["icd_code"],
                admit=admit,
                discharge=admit,
                amount_pkr=pkg["rate_pkr"],
                fraud_type="upcoding",
                status=5,
                risk_score=65,
                risk_level="HIGH",
            )
        )
        idx += 1

    # 10 duplicate admissions
    for k in range(10):
        hosp1, hosp2 = random.sample(active_hospitals, 2)
        pat = patients[k]
        admit = date(2026, 10, 10 + (k % 15))
        claims.append(
            make_claim_record(
                idx=idx,
                hospital=hosp2,
                patient=pat,
                pkg_code=102,
                dx_code="K80",
                admit=admit,
                discharge=admit + timedelta(days=2),
                amount_pkr=75000,
                fraud_type="duplicate_admission",
                status=5,
                risk_score=85,
                risk_level="CRITICAL",
            )
        )
        idx += 1

    # 8 volume spikes (Swat Medical Complex)
    spike_hosp = active_hospitals[10]
    for k in range(8):
        pat = patients[100 + k]
        admit = date(2026, 11, 20)
        claims.append(
            make_claim_record(
                idx=idx,
                hospital=spike_hosp,
                patient=pat,
                pkg_code=114,
                dx_code="J18",
                admit=admit,
                discharge=admit + timedelta(days=2),
                amount_pkr=38000,
                fraud_type="volume_spike",
                status=5,
                risk_score=82,
                risk_level="CRITICAL",
            )
        )
        idx += 1

    # 8 unregistered hospitals
    for k in range(8):
        hosp = suspended_hospitals[k % len(suspended_hospitals)]
        pat = patients[200 + k]
        admit = date(2026, 11, 1 + k)
        claims.append(
            make_claim_record(
                idx=idx,
                hospital=hosp,
                patient=pat,
                pkg_code=105,
                dx_code="H25",
                admit=admit,
                discharge=admit + timedelta(days=1),
                amount_pkr=32000,
                fraud_type="unregistered_hospital",
                status=5,
                risk_score=80,
                risk_level="CRITICAL",
            )
        )
        idx += 1

    # 7 dx_procedure_mismatch
    for k in range(7):
        hosp = random.choice(active_hospitals)
        pat = patients[300 + k]
        admit = date(2026, 11, 5 + k)
        claims.append(
            make_claim_record(
                idx=idx,
                hospital=hosp,
                patient=pat,
                pkg_code=109,
                dx_code="H25",  # Cataract ICD billed under Knee Replacement
                admit=admit,
                discharge=admit + timedelta(days=4),
                amount_pkr=220000,
                fraud_type="dx_procedure_mismatch",
                status=5,
                risk_score=75,
                risk_level="HIGH",
            )
        )
        idx += 1

    # 5 family_limit
    rich_fam_pat = patients[400]
    for k in range(5):
        hosp = active_hospitals[k % len(active_hospitals)]
        admit = date(2026, 9, 1 + k * 5)
        claims.append(
            make_claim_record(
                idx=idx,
                hospital=hosp,
                patient=rich_fam_pat,
                pkg_code=106,
                dx_code="I21",
                admit=admit,
                discharge=admit + timedelta(days=3),
                amount_pkr=320000,
                fraud_type="family_limit",
                status=5,
                risk_score=80,
                risk_level="CRITICAL",
            )
        )
        idx += 1

    # 9 hand-picked demo claims
    demo_specs = [
        ("D-1", 101, "11111111-1111-1111-1111-111111111111", 101, "K35", "2026-11-18", "2026-11-20", 48000, "CLEAN", [], 0, 2, "1730100000001"),
        ("D-2", 102, "22222222-2222-2222-2222-222222222222", 103, "O82", "2026-11-21", "2026-11-21", 54000, "UPCODING_SHORT_STAY", ["DISPROPORTIONATE_SHORT_STAY", "STAY_DURATION_ANOMALY"], 30, 2, "1730100000002"),
        ("D-3", 103, "88888888-8888-8888-8888-888888888888", 110, "N18", "2026-11-15", "2026-11-16", 14500, "CLEAN", [], 0, 3, "1730100000003"),
        ("D-4", 104, "55555555-5555-5555-5555-555555555555", 102, "K80", "2026-10-10", "2026-10-12", 78000, "DUPLICATE_ADMISSION", ["OVERLAPPING_ADMISSION"], 35, 5, patients[0]["cnic"]),
        ("D-5", 105, "16161616-1616-1616-1616-161616161616", 105, "H25", "2026-11-19", "2026-11-20", 35000, "UNREGISTERED_HOSPITAL", ["HOSPITAL_UNREGISTERED"], 40, 5, "1730100000005"),
        ("D-6", 106, "44444444-4444-4444-4444-444444444444", 106, "I21", "2026-11-17", "2026-11-20", 340000, "CLEAN", [], 0, 2, "1730100000006"),
        ("D-7", 107, "33333333-3333-3333-3333-333333333333", 109, "H25", "2026-11-18", "2026-11-22", 245000, "DX_MISMATCH", ["ICD10_PACKAGE_MISMATCH"], 25, 2, "1730100000007"),
        ("D-8", 108, "bbbbbbbb-1111-1111-1111-111111111111", 114, "J18", "2026-11-20", "2026-11-22", 39000, "VOLUME_SPIKE", ["HOSPITAL_VOLUME_SPIKE"], 25, 2, "1730100000008"),
        ("D-9", 109, "99999999-9999-9999-9999-999999999999", 111, "S72", "2026-11-19", "2026-11-22", 72000, "FAMILY_LIMIT", ["FAMILY_ANNUAL_LIMIT_EXCEEDED"], 30, 5, rich_fam_pat["cnic"]),
        ("D-10", 110, "16161616-1616-1616-1616-161616161616", 105, "H25", "2026-11-25", "2026-11-26", 35000, "COMPOUND_HIGH", ["HOSPITAL_UNREGISTERED", "FAMILY_ANNUAL_LIMIT_EXCEEDED"], 70, 2, rich_fam_pat["cnic"]),
        ("D-11", 111, "11111111-1111-1111-1111-111111111111", 101, "H25", "2026-11-19", "2026-11-20", 48000, "COMPOUND_CRITICAL", ["OVERLAPPING_ADMISSION", "FAMILY_ANNUAL_LIMIT_EXCEEDED", "ICD10_PACKAGE_MISMATCH"], 90, 5, rich_fam_pat["cnic"]),
    ]

    demo_claims: List[Dict[str, Any]] = []
    for demo_id, ref_num, hosp_id, pkg_code, dx, adm, dis, amt, archetype, exp_flags, exp_score, exp_status, cnic in demo_specs:
        cid = _deterministic_uuid(900000 + ref_num)
        p_ref = compute_patient_ref(cnic)
        f_ref = rich_fam_pat["family_ref"] if demo_id in ("D-9", "D-10", "D-11") else compute_family_ref(cnic)
        doc_hash = hashlib.sha256(f"demo-doc-{demo_id}".encode("utf-8")).hexdigest()
        fp = compute_claim_fingerprint(cid, hosp_id, p_ref, f_ref, pkg_code, dx, adm, dis, amt, doc_hash)
        demo_claims.append(
            {
                "demo_id": demo_id,
                "claim_id": cid,
                "claim_ref": f"SC-2026-000{ref_num}",
                "hospital_id": hosp_id,
                "patient_ref": p_ref,
                "family_ref": f_ref,
                "package_code": pkg_code,
                "diagnosis_code": dx,
                "admit_date": adm,
                "discharge_date": dis,
                "claim_amount_pkr": amt,
                "document_hash": doc_hash,
                "fingerprint": fp,
                "fraud_archetype": archetype,
                "expected_findings": exp_flags,
                "expected_min_score": exp_score,
                "expected_status": exp_status,
            }
        )

    dataset = {
        "hospitals": hospitals,
        "patients": patients,
        "claims": claims,
        "demo_claims": demo_claims,
    }

    with open(output_dir / "synthetic_500.json", "w", encoding="utf-8") as f:
        json.dump(dataset, f, indent=2)

    with open(output_dir / "demo_claims.json", "w", encoding="utf-8") as f:
        json.dump(demo_claims, f, indent=2)

    return dataset


def load_synthetic_into_db(db: Session, dataset: Dict[str, Any]) -> int:
    """Load generated hospitals, patients, and claims into SQLite idempotently."""
    seed_database(db)

    for h in dataset["hospitals"]:
        if not db.query(Hospital).filter(Hospital.id == h["id"]).first():
            db.add(Hospital(**h))
    db.flush()

    seen_patients = set()
    for p in dataset["patients"]:
        if p["patient_ref"] in seen_patients:
            continue
        seen_patients.add(p["patient_ref"])
        if not db.query(Patient).filter(Patient.patient_ref == p["patient_ref"]).first():
            db.add(Patient(patient_ref=p["patient_ref"], family_ref=p["family_ref"]))
    db.flush()

    inserted = 0
    for c in dataset["claims"]:
        exists = (
            db.query(Claim)
            .filter((Claim.claim_id == c["claim_id"]) | (Claim.claim_ref == c["claim_ref"]))
            .first()
        )
        if not exists:
            claim_data = {k: v for k, v in c.items() if k != "fraud_type"}
            db.add(Claim(**claim_data))
            inserted += 1
    db.commit()
    return inserted


if __name__ == "__main__":
    init_db()
    data = generate_kp_dataset()
    session = SessionLocal()
    try:
        count = load_synthetic_into_db(session, data)
        print(f"Generated 500 synthetic claims + 9 demo claims. Inserted {count} new claims into DB.")
    finally:
        session.close()
