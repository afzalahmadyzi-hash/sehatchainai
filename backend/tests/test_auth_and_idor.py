from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.security import get_password_hash
from app.models.entities import User
from tests.conftest import TestingSessionLocal


def test_login_success_and_me(client: TestClient, kth_headers):
    res = client.get("/api/auth/me", headers=kth_headers)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["email"] == "kth@sehatchain.gov.pk"
    assert data["role"] == "HOSPITAL"


def test_login_failure_and_rate_limit(client: TestClient):
    for _ in range(5):
        res = client.post(
            "/api/auth/login",
            json={"email": "kth@sehatchain.gov.pk", "password": "WrongPassword!"},
        )
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "INVALID_CREDENTIALS"

    # 6th attempt triggers rate limiter
    res = client.post(
        "/api/auth/login",
        json={"email": "kth@sehatchain.gov.pk", "password": settings.DEMO_HOSPITAL_PASSWORD},
    )
    assert res.status_code == 429
    assert res.json()["error"]["code"] == "RATE_LIMITED"


def test_disabled_account_rejected(client: TestClient):
    db = TestingSessionLocal()
    disabled_email = "disabled@sehatchain.gov.pk"
    if not db.query(User).filter(User.email == disabled_email).first():
        db.add(
            User(
                email=disabled_email,
                password_hash=get_password_hash("Disabled@2026!"),
                role="AUDITOR",
                is_active=False,
            )
        )
        db.commit()
    db.close()

    res = client.post(
        "/api/auth/login", json={"email": disabled_email, "password": "Disabled@2026!"}
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "ACCOUNT_DISABLED"


def test_role_restrictions(client: TestClient, kth_headers, auditor_headers):
    # Unauthenticated
    assert client.get("/api/auth/me").status_code == 401

    # Hospital cannot list hospitals or create hospital
    assert client.get("/api/hospitals", headers=kth_headers).status_code == 403
    assert (
        client.post(
            "/api/hospitals",
            json={"name": "Rogue", "wallet_address": "0x" + "1" * 40},
            headers=kth_headers,
        ).status_code
        == 403
    )

    # Auditor cannot submit claims
    res = client.post(
        "/api/claims",
        json={
            "cnic_digits": "1730112345671",
            "family_digits": "1730112345671",
            "package_code": 101,
            "diagnosis_code": "K35",
            "admit_date": "2026-11-20",
            "discharge_date": "2026-11-22",
            "claim_amount_pkr": 45000,
            "document_hash": "a" * 64,
        },
        headers=auditor_headers,
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"


def test_hospital_idor_isolation(client: TestClient, kth_headers, lrh_headers):
    payload = {
        "cnic_digits": "1730155555551",
        "family_digits": "1730155555551",
        "package_code": 101,
        "diagnosis_code": "K35",
        "procedure_details": "KTH private claim",
        "admit_date": "2026-11-20",
        "discharge_date": "2026-11-22",
        "claim_amount_pkr": 45000,
        "document_hash": "c" * 64,
    }
    create_res = client.post("/api/claims", json=payload, headers=kth_headers)
    assert create_res.status_code == 201
    claim_id = create_res.json()["data"]["claim_id"]

    # LRH cannot read KTH's claim directly (IDOR -> 404)
    idor_get = client.get(f"/api/claims/{claim_id}", headers=lrh_headers)
    assert idor_get.status_code == 404

    idor_analysis = client.get(f"/api/claims/{claim_id}/analysis", headers=lrh_headers)
    assert idor_analysis.status_code == 404

    # LRH list does not include KTH's claim
    lrh_list = client.get("/api/claims", headers=lrh_headers).json()["data"]
    assert all(c["claim_id"] != claim_id for c in lrh_list)
