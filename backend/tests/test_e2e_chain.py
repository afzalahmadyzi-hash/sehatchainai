import pytest
from fastapi.testclient import TestClient

from app.blockchain.client import chain_client
from app.core.config import settings
from app.models.entities import Claim
from app.services.claims_service import run_claim_analysis
from tests.conftest import TestingSessionLocal


@pytest.mark.integration
def test_e2e_local_hardhat_full_lifecycle(client: TestClient, kth_headers, auditor_headers):
    """
    Full E2E against live local Hardhat node:
    submit -> registered -> analysed -> escalated -> patient dispute ->
    auditor decision -> verify VERIFIED -> tamper DB -> verify MISMATCH.
    """
    if not chain_client.is_connected() or not chain_client.contract:
        pytest.skip("Local Hardhat node or CONTRACT_ADDRESS not available")

    payload = {
        "cnic_digits": "1730198765431",
        "family_digits": "1730198765431",
        "package_code": 101,
        "diagnosis_code": "K35",
        "procedure_details": "E2E Hardhat verification claim",
        "admit_date": "2026-11-20",
        "discharge_date": "2026-11-22",
        "claim_amount_pkr": 48000,
        "document_hash": "a" * 64,
    }
    r_sub = client.post("/api/claims", json=payload, headers=kth_headers)
    assert r_sub.status_code == 201
    claim_id = r_sub.json()["data"]["claim_id"]
    secret = r_sub.json()["data"]["patient_verification_secret"]

    # Wait / verify chain registration & analysis
    db = TestingSessionLocal()
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    if claim.status == 1:
        chain_client.register_claim(
            claim.claim_id,
            claim.package_code,
            claim.claim_amount_pkr,
            claim.fingerprint,
            claim.hospital_id,
            db=db,
        )
        run_claim_analysis(db, claim_id, sync_chain=True)
    db.close()

    # Verify VERIFIED
    v1 = client.post(f"/api/claims/{claim_id}/verify")
    assert v1.status_code == 200
    assert v1.json()["data"]["result"] == "VERIFIED"

    # Patient dispute -> ESCALATED (5)
    p_resp = client.post(
        "/api/patient/respond",
        json={"claim_id": claim_id, "confirmed": False, "verification_secret": secret},
    )
    assert p_resp.status_code == 200
    assert p_resp.json()["data"]["status"] == 5

    # Auditor rejects
    dec = client.post(
        f"/api/claims/{claim_id}/decisions",
        json={"decision": 4, "reason_text": "E2E test confirmed patient dispute."},
        headers=auditor_headers,
    )
    assert dec.status_code == 200
    assert dec.json()["data"]["status"] == 4

    # Blockchain info shows StatusChanged events
    bc = client.get(f"/api/claims/{claim_id}/blockchain")
    assert bc.status_code == 200
    assert len(bc.json()["data"]["status_events"]) >= 2

    # Tamper DB -> MISMATCH
    db = TestingSessionLocal()
    claim = db.query(Claim).filter(Claim.claim_id == claim_id).first()
    claim.claim_amount_pkr = 99999
    db.commit()
    db.close()

    v2 = client.post(f"/api/claims/{claim_id}/verify")
    assert v2.status_code == 200
    assert v2.json()["data"]["result"] == "MISMATCH"


@pytest.mark.fuji
def test_fuji_smoke():
    if settings.CHAIN_PROFILE.lower() != "fuji" or not chain_client.contract:
        pytest.skip("Fuji profile or deployments/fuji.json not configured")
    health = chain_client.health_check()
    assert health["rpc_connected"] is True
    assert health["chain_id_match"] is True
    assert health["contract_deployed"] is True
