import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.models.entities import BlockchainTransaction, Claim, PatientVerificationToken
from app.services.fingerprint import compute_token_hash
from tests.conftest import TestingSessionLocal


def test_claim_validation_errors(client: TestClient, kth_headers):
    base = {
        "cnic_digits": "1730111111111",
        "family_digits": "1730111111111",
        "package_code": 101,
        "diagnosis_code": "K35",
        "admit_date": "2026-11-20",
        "discharge_date": "2026-11-22",
        "claim_amount_pkr": 45000,
        "document_hash": "d" * 64,
    }

    # Amount above package ceiling (101 max is 60000)
    over = {**base, "claim_amount_pkr": 90000}
    r1 = client.post("/api/claims", json=over, headers=kth_headers)
    assert r1.status_code == 400
    assert r1.json()["error"]["code"] == "AMOUNT_ABOVE_RATE"

    # Disallowed ICD-10 for package 101
    bad_dx = {**base, "diagnosis_code": "H25"}
    r2 = client.post("/api/claims", json=bad_dx, headers=kth_headers)
    assert r2.status_code == 400
    assert r2.json()["error"]["code"] == "INVALID_DIAGNOSIS"

    # Discharge < admit
    bad_dates = {**base, "admit_date": "2026-11-22", "discharge_date": "2026-11-20"}
    r3 = client.post("/api/claims", json=bad_dates, headers=kth_headers)
    assert r3.status_code == 400
    assert r3.json()["error"]["code"] == "INVALID_DATES"


def test_idempotency_and_patient_secret_flow(client: TestClient, kth_headers, auditor_headers):
    idem_key = str(uuid.uuid4())
    payload = {
        "cnic_digits": "1730177777771",
        "family_digits": "1730177777771",
        "package_code": 101,
        "diagnosis_code": "K35",
        "procedure_details": "Idempotent appendectomy",
        "admit_date": "2026-11-18",
        "discharge_date": "2026-11-20",
        "claim_amount_pkr": 48000,
        "document_hash": "e" * 64,
    }

    r1 = client.post(
        "/api/claims", json=payload, headers={**kth_headers, "Idempotency-Key": idem_key}
    )
    assert r1.status_code == 201
    data1 = r1.json()["data"]
    claim_id = data1["claim_id"]
    secret = data1["patient_verification_secret"]
    assert secret is not None

    # Replay same key + same payload -> 200 and same claim_id
    r2 = client.post(
        "/api/claims", json=payload, headers={**kth_headers, "Idempotency-Key": idem_key}
    )
    assert r2.status_code == 200
    assert r2.json()["data"]["claim_id"] == claim_id

    # Replay same key + different payload -> 409 IDEMPOTENCY_CONFLICT
    r3 = client.post(
        "/api/claims",
        json={**payload, "claim_amount_pkr": 49000},
        headers={**kth_headers, "Idempotency-Key": idem_key},
    )
    assert r3.status_code == 409
    assert r3.json()["error"]["code"] == "IDEMPOTENCY_CONFLICT"

    # Patient verify with secret
    pv = client.post(
        "/api/patient/verify",
        json={"cnic_digits": "1730177777771", "verification_secret": secret},
    )
    assert pv.status_code == 200
    assert len(pv.json()["data"]["claims"]) == 1

    # Patient dispute escalates to status 5
    pr = client.post(
        "/api/patient/respond",
        json={"claim_id": claim_id, "confirmed": False, "verification_secret": secret},
    )
    assert pr.status_code == 200
    assert pr.json()["data"]["status"] == 5

    # Reusing already-used secret fails
    pr_reuse = client.post(
        "/api/patient/respond",
        json={"claim_id": claim_id, "confirmed": True, "verification_secret": secret},
    )
    assert pr_reuse.status_code == 401
    assert pr_reuse.json()["error"]["code"] == "INVALID_TOKEN"

    # Duplicate response without secret fails
    pr_dup = client.post("/api/patient/respond", json={"claim_id": claim_id, "confirmed": True})
    assert pr_dup.status_code == 400
    assert pr_dup.json()["error"]["code"] == "RESPONSE_ALREADY_RECORDED"

    # Auditor rejects escalated claim
    dec = client.post(
        f"/api/claims/{claim_id}/decisions",
        json={"decision": 4, "reason_text": "Patient disputed admission; verified ghost billing."},
        headers=auditor_headers,
    )
    assert dec.status_code == 200
    assert dec.json()["data"]["status"] == 4

    # Terminal state rejects further decision
    dec_again = client.post(
        f"/api/claims/{claim_id}/decisions",
        json={"decision": 3, "reason_text": "Attempting illegal transition from terminal state."},
        headers=auditor_headers,
    )
    assert dec_again.status_code == 400
    assert dec_again.json()["error"]["code"] == "INVALID_TRANSITION"


def test_expired_patient_token(client: TestClient, kth_headers):
    payload = {
        "cnic_digits": "1730166666661",
        "family_digits": "1730166666661",
        "package_code": 101,
        "diagnosis_code": "K35",
        "admit_date": "2026-11-18",
        "discharge_date": "2026-11-20",
        "claim_amount_pkr": 42000,
        "document_hash": "f" * 64,
    }
    r = client.post("/api/claims", json=payload, headers=kth_headers)
    assert r.status_code == 201
    secret = r.json()["data"]["patient_verification_secret"]

    db = TestingSessionLocal()
    tok = (
        db.query(PatientVerificationToken)
        .filter(PatientVerificationToken.token_hash == compute_token_hash(secret))
        .first()
    )
    tok.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
    db.commit()
    db.close()

    pv = client.post(
        "/api/patient/verify",
        json={"cnic_digits": "1730166666661", "verification_secret": secret},
    )
    assert pv.status_code == 401
    assert pv.json()["error"]["code"] == "TOKEN_EXPIRED"


def test_verify_tamper_detection_and_blockchain_unavailable(client: TestClient, kth_headers):
    payload = {
        "cnic_digits": "1730144444441",
        "family_digits": "1730144444441",
        "package_code": 101,
        "diagnosis_code": "K35",
        "admit_date": "2026-11-18",
        "discharge_date": "2026-11-20",
        "claim_amount_pkr": 44000,
        "document_hash": "1" * 64,
    }
    r = client.post("/api/claims", json=payload, headers=kth_headers)
    assert r.status_code == 201
    claim_id = r.json()["data"]["claim_id"]

    # When local Hardhat is offline, tx row is saved as FAILED with clear error
    db = TestingSessionLocal()
    txs = db.query(BlockchainTransaction).filter(BlockchainTransaction.claim_id == claim_id).all()
    assert len(txs) >= 1
    assert any(t.status in ("FAILED", "CONFIRMED") for t in txs)

    # Tamper amount directly in DB -> verify detects MISMATCH
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    claim.claim_amount_pkr = 99999
    db.commit()
    db.close()

    v = client.post(f"/api/claims/{claim_id}/verify")
    assert v.status_code == 200
    assert v.json()["data"]["verdict"] == "MISMATCH"
    assert v.json()["data"]["verified"] is False

    # Complaint escalates claim & blockchain info returns tx history
    comp = client.post(
        "/api/patient/complaints",
        json={
            "claim_id": claim_id,
            "complaint_type": "OVERBILLING",
            "details": "Hospital billed for procedure not performed.",
        },
    )
    assert comp.status_code == 201
    bc = client.get(f"/api/claims/{claim_id}/blockchain")
    assert bc.status_code == 200
    assert len(bc.json()["data"]["transactions"]) >= 1


def test_dashboard_and_health(client: TestClient, admin_headers):
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["data"]["database"] == "CONNECTED"

    d = client.get("/api/dashboard/summary", headers=admin_headers)
    assert d.status_code == 200
    data = d.json()["data"]
    assert "counts_by_status" in data
    assert "pkr_by_status" in data
    assert "risk_mix" in data
    assert "top_hospitals_by_risk" in data
