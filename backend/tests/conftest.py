import os
from typing import Dict

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routers import claims as claims_router
from app.core.config import settings
from app.core.security import login_rate_limiter
from app.db.seed import seed_database
from app.db.session import get_db
from app.main import app
from app.models.entities import Base

TEST_DB_FILE = "./test_sehatchain_phase1.db"
if os.path.exists(TEST_DB_FILE):
    os.remove(TEST_DB_FILE)

test_engine = create_engine(f"sqlite:///{TEST_DB_FILE}", connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db
claims_router.SessionLocal = TestingSessionLocal


@pytest.fixture(scope="session", autouse=True)
def setup_test_db():
    Base.metadata.create_all(bind=test_engine)
    db = TestingSessionLocal()
    seed_database(db)
    db.close()
    yield
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()
    if os.path.exists(TEST_DB_FILE):
        try:
            os.remove(TEST_DB_FILE)
        except OSError:
            pass


@pytest.fixture(autouse=True)
def reset_rate_limiter():
    login_rate_limiter._failures.clear()
    yield


@pytest.fixture(scope="session")
def client() -> TestClient:
    return TestClient(app)


def _login(client: TestClient, email: str, password: str) -> Dict[str, str]:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    token = res.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def admin_headers(client: TestClient) -> Dict[str, str]:
    return _login(client, "admin@sehatchain.gov.pk", settings.DEMO_ADMIN_PASSWORD)


@pytest.fixture(scope="session")
def auditor_headers(client: TestClient) -> Dict[str, str]:
    return _login(client, "auditor@sehatchain.gov.pk", settings.DEMO_AUDITOR_PASSWORD)


@pytest.fixture(scope="session")
def kth_headers(client: TestClient) -> Dict[str, str]:
    return _login(client, "kth@sehatchain.gov.pk", settings.DEMO_HOSPITAL_PASSWORD)


@pytest.fixture(scope="session")
def lrh_headers(client: TestClient) -> Dict[str, str]:
    return _login(client, "lrh@sehatchain.gov.pk", settings.DEMO_HOSPITAL_PASSWORD)
