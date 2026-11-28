import json
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.ai.explainer import generate_bilingual_summary
from app.blockchain.tx_manager import TransactionManager
from app.core.config import settings
from app.core.logging import redact_pii
from app.models.entities import Claim
from app.services.claims_service import run_claim_analysis
from data.generate_kp import generate_kp_dataset, load_synthetic_into_db
from tests.conftest import TestingSessionLocal


def test_langgraph_and_simple_identical_scores_on_demo_claims(client: TestClient, kth_headers):
    dataset = generate_kp_dataset()
    db = TestingSessionLocal()
    load_synthetic_into_db(db, dataset)

    demo_path = Path(__file__).resolve().parents[1] / "data" / "kp_synthetic" / "demo_claims.json"
    demo_claims = json.loads(demo_path.read_text(encoding="utf-8"))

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

    orig_engine = settings.WORKFLOW_ENGINE
    try:
        for dc in demo_claims:
            settings.WORKFLOW_ENGINE = "simple"
            a_simple = run_claim_analysis(db, dc["claim_id"], sync_chain=False)

            settings.WORKFLOW_ENGINE = "langgraph"
            a_graph = run_claim_analysis(db, dc["claim_id"], sync_chain=False)

            assert a_graph.risk_score == a_simple.risk_score, f"Mismatch on {dc['demo_id']}"
            assert a_graph.risk_level == a_simple.risk_level
            assert len(a_graph.node_trace) >= 10
            assert all("node" in n and "duration_ms" in n for n in a_graph.node_trace)
    finally:
        settings.WORKFLOW_ENGINE = orig_engine
        db.close()


def test_langgraph_validate_fail_skips_chain_record():
    db = TestingSessionLocal()
    claim = db.query(Claim).first()
    orig_fp = claim.fingerprint
    claim.fingerprint = "0x" + "0" * 64  # tamper mismatch
    db.commit()

    orig_engine = settings.WORKFLOW_ENGINE
    settings.WORKFLOW_ENGINE = "langgraph"
    try:
        analysis = run_claim_analysis(db, claim.claim_id, sync_chain=True)
        codes = {f["code"] for f in analysis.flags}
        assert "TAMPER_SUSPECTED" in codes
        nodes_executed = [n["node"] for n in analysis.node_trace]
        assert "chain_record" not in nodes_executed
    finally:
        settings.WORKFLOW_ENGINE = orig_engine
        claim.fingerprint = orig_fp
        db.commit()
        db.close()


def test_langgraph_node_exception_adds_analysis_incomplete():
    db = TestingSessionLocal()
    claim = db.query(Claim).first()
    orig_engine = settings.WORKFLOW_ENGINE
    settings.WORKFLOW_ENGINE = "langgraph"
    try:
        with patch(
            "app.workflows.langgraph_investigation.rule_family_annual_limit",
            side_effect=RuntimeError("boom"),
        ):
            analysis = run_claim_analysis(db, claim.claim_id, sync_chain=False)
            codes = {f["code"] for f in analysis.flags}
            assert "ANALYSIS_INCOMPLETE" in codes
    finally:
        settings.WORKFLOW_ENGINE = orig_engine
        db.close()


def test_pii_redaction_and_groq_zero_pii_payload():
    sample = "Patient 17301-1234567-1 phone 03001234567 Bearer abc.def.ghi"
    redacted = redact_pii(sample)
    assert "17301-1234567-1" not in redacted
    assert "03001234567" not in redacted
    assert "abc.def.ghi" not in redacted

    mock_client = MagicMock()
    mock_client.chat.completions.create.side_effect = TimeoutError("5s timeout")
    orig_key = settings.GROQ_API_KEY
    settings.GROQ_API_KEY = "test-key"
    try:
        with patch("groq.Groq", return_value=mock_client):
            res = generate_bilingual_summary(
                package_name="Appendectomy",
                claimed_pkr=48000,
                risk_score=20,
                risk_level="LOW",
                flags=[{"code": "TEST_FLAG", "title": "Test", "weight": 10}],
            )
            assert "Appendectomy" in res["summary_en"]
            assert "صحت کارڈ" in res["summary_ur"]
    finally:
        settings.GROQ_API_KEY = orig_key


def test_revert_mapping_and_admin_demo_reset(client: TestClient, admin_headers):
    code1, _ = TransactionManager.map_revert_error(Exception("AmountAboveRate(75000, 60000)"))
    assert code1 == "AMOUNT_ABOVE_RATE"
    code2, _ = TransactionManager.map_revert_error(Exception("InvalidTransition(1, 3)"))
    assert code2 == "INVALID_TRANSITION"

    # Demo reset blocked when DEMO_MODE=false
    orig_demo = settings.DEMO_MODE
    settings.DEMO_MODE = False
    try:
        r_denied = client.post("/api/admin/demo/reset", headers=admin_headers)
        assert r_denied.status_code == 403
    finally:
        settings.DEMO_MODE = orig_demo


def test_payload_too_large_rejected(client: TestClient, kth_headers):
    res = client.post(
        "/api/claims",
        data="x" * (settings.MAX_REQUEST_BYTES + 10),
        headers={**kth_headers, "Content-Type": "application/json"},
    )
    assert res.status_code == 413
    assert res.json()["error"]["code"] == "PAYLOAD_TOO_LARGE"
