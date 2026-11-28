# SehatChain AI — Backend & AI Phase 1 Report

**Role:** Principal Backend & AI Engineer  
**Scope:** `backend/` only (zero edits to `frontend/` or `blockchain/`)  
**Status:** Phase 1 Complete (LangGraph orchestration & Avalanche Fuji deployment reserved for Phase 2)

---

## 1. Summary of Implemented Architecture

- **Core (`app/core/`)**:
  - `config.py`: `pydantic-settings` configuration failing fast on missing `JWT_SECRET` / `PATIENT_REF_SECRET`, loading `hospital_keys.json` and role private keys from env.
  - `security.py`: `bcrypt` password hashing, 60-minute HS256 JWTs, `get_current_user`, `require_roles(...)`, and in-memory `LoginRateLimiter` (5 failed attempts / 15 min).
  - `logging.py`: Structured JSON access logger with `X-Request-Id` context middleware and `PIIRedactionFilter` scrubbing CNICs, Pakistani phone numbers, and Bearer tokens.
  - `errors.py`: Standardized `{"error": {"code", "message", "request_id"}}` exception handlers and full error-code catalogue.
- **Database & Synthetic Data (`app/db/`, `app/models/`, `data/`)**:
  - `models/entities.py`: SQLAlchemy 2 models for `users`, `hospitals`, `packages`, `patients`, `claims`, `claim_ai_analyses`, `claim_audit_logs`, `blockchain_transactions`, `patient_verification_tokens`, `patient_complaints`, and `idempotency_records`.
  - `db/init.py` & `db/seed.py`: Schema creation and idempotent seeding of packages `101–115` (with ICD-10 allow-lists & expected stay days), 4 demo hospitals, and demo users.
  - `data/generate_kp.py`: Deterministic (`seed=42`) generator producing 20 KP hospitals, 300 families, 1,200 pseudonymous patients, 500 claims (~10% across 6 fraud archetypes), and `data/kp_synthetic/demo_claims.json` (9 demo claims).
- **Services & API (`app/services/`, `app/api/routers/`)**:
  - `fingerprint.py`: `to_bytes32`, `from_bytes32`, HMAC-SHA256 `patient_ref`/`family_ref`, canonical JSON SHA-256 `fingerprint`, `analysisHash`, `reasonHash`, and `token_hash`.
  - `claims_service.py`, `patient_service.py`, `dashboard_service.py`: Idempotent `POST /api/claims` (`201 Created`, 7-day hashed patient secret returned once), hospital IDOR isolation, state-transition enforcement, auditor decisions, integrity verification (`VERIFIED` / `MISMATCH` / `CHAIN_UNAVAILABLE`), patient dispute escalation, complaints, and dashboard KPIs.
- **AI Forensics & ML (`app/ai/`, `ml/`)**:
  - `rules.py`: 8 deterministic rules across 5 categories (`hospital`, `duplicate`, `billing`, `clinical`, `pattern`) using pseudonymous evidence only.
  - `features.py` & `ml_model.py`: 7 provider-level features computed from SQLite in the exact Kaggle training schema; loads `ml/artifacts/model.joblib`.
  - `scoring.py`: Category-max aggregation capped at 100, risk-level mapping (`LOW`/`MEDIUM`/`HIGH`/`CRITICAL`), and recommended auditor actions.
  - `explainer.py`: Groq JSON `{summary_en, summary_ur}` with 5s timeout and deterministic bilingual template fallback.
- **Blockchain Client (`app/blockchain/`)**:
  - `client.py` & `tx_manager.py`: Web3.py `ChainClient` + `TransactionManager` with per-wallet nonce mutex locks, +20% gas buffer, 60s receipt timeout, Solidity custom-error mapping, safe `getClaim` retry check, and `PENDING` -> `CONFIRMED`/`FAILED` DB persistence.

---

## 2. Verification Results

- **Lint & Formatting:**
  - `ruff check app tests`: `All checks passed!` (0 errors)
  - `black --check app tests`: `35 files would be left unchanged.`
- **Unit & API Tests (`pytest -m "not integration" --cov=app.services --cov=app.ai`):**
  - **17 passed, 0 failed** (`1 deselected` integration test requiring live Hardhat node)
  - **Coverage on `app.services` and `app.ai`: 90% total** (`fingerprint.py` 100%, `scoring.py` 100%, `rules.py` 98%, `dashboard_service.py` 97%, `patient_service.py` 96%, `features.py` 91%, `claims_service.py` 87%, `ml_model.py` 82%).
- **Swagger / OpenAPI:** Verified all 17 routes registered under `/api` (`auth/login`, `auth/me`, `hospitals`, `packages`, `claims`, `claims/{claim_id}`, `claims/{claim_id}/analyze`, `claims/{claim_id}/analysis`, `claims/{claim_id}/decisions`, `claims/{claim_id}/verify`, `claims/{claim_id}/blockchain`, `patient/verify`, `patient/respond`, `patient/complaints`, `dashboard/summary`, `health`).

---

## 3. Measured Kaggle ML Metrics (`ml/artifacts/metrics.json`)

Trained via `ml/train_kaggle.py` on the Kaggle Healthcare Provider Fraud Detection dataset (`backend/data/kaggle/`, 5,410 providers; stratified 80/20 split: 4,328 train / 1,082 test; 9.33% positive rate):

| Model | ROC-AUC | PR-AUC | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|
| **XGBoost (`scale_pos_weight=9.6864`)** | **0.9567** | **0.7365** | 0.4815 | **0.9010** | **0.6276** |
| **Isolation Forest (Baseline)** | 0.8584 | — | 0.3833 | 0.4554 | 0.4163 |

---

## 4. Sample Analysis JSON (3 Demo Claims)

### D-1 (`SC-2026-000101` — Clean)
```json
{
  "demo_id": "D-1",
  "claim_ref": "SC-2026-000101",
  "risk_score": 0,
  "risk_level": "LOW",
  "flags": [],
  "breakdown": {"hospital": 0, "duplicate": 0, "billing": 0, "clinical": 0, "pattern": 0},
  "recommended_action": "APPROVE_RECOMMENDED",
  "patient_summary": "Claim for Appendectomy (PKR 48,000). Risk Level: LOW. Triggered findings: None.",
  "patient_summary_ur": "صحت کارڈ دعویٰ برائے Appendectomy (رقم: 48,000 روپے)۔ خطرے کی سطح: LOW۔",
  "analysis_hash": "0xa32e26b941487ccba672707b31be9d6977452370e37fe6e3526e71fe2cf6a88a"
}
```

### D-2 (`SC-2026-000102` — Short-Stay Surgical Upcoding)
```json
{
  "demo_id": "D-2",
  "claim_ref": "SC-2026-000102",
  "risk_score": 30,
  "risk_level": "MEDIUM",
  "flags": [
    {
      "code": "DISPROPORTIONATE_SHORT_STAY",
      "title": "High-Cost Surgical Claim with Minimal Inpatient Stay",
      "category": "billing",
      "weight": 15,
      "severity": "MEDIUM",
      "evidence": {"claim_amount_pkr": 54000, "package_rate_pkr": 55000, "duration_days": 0, "pct_of_ceiling": 98.2}
    },
    {
      "code": "STAY_DURATION_ANOMALY",
      "title": "Inpatient Stay Duration Deviates from Clinical Benchmark",
      "category": "clinical",
      "weight": 15,
      "severity": "MEDIUM",
      "evidence": {"duration_days": 0, "expected_stay_days": 3, "variance_ratio": 0.0}
    }
  ],
  "breakdown": {"hospital": 0, "duplicate": 0, "billing": 15, "clinical": 15, "pattern": 0},
  "recommended_action": "STANDARD_REVIEW",
  "analysis_hash": "0xca09730a599bf74df8bcb4e7afb28f5d17ff2218425e8e799da65ca6fe190cc5"
}
```

### D-4 (`SC-2026-000104` — Duplicate / Overlapping Admission)
```json
{
  "demo_id": "D-4",
  "claim_ref": "SC-2026-000104",
  "risk_score": 35,
  "risk_level": "MEDIUM",
  "flags": [
    {
      "code": "OVERLAPPING_ADMISSION",
      "title": "Overlapping Inpatient Admission Across Hospitals",
      "category": "duplicate",
      "weight": 35,
      "severity": "HIGH",
      "evidence": {"conflicting_claim_ref": "SC-2026-000463", "conflicting_hospital_id": "88888888-8888-8888-8888-888888888888", "overlap_days": 3}
    },
    {
      "code": "EXACT_DUPLICATE_CLAIM",
      "title": "Duplicate Claim for Same Patient, Package, and Admit Date",
      "category": "duplicate",
      "weight": 35,
      "severity": "HIGH",
      "evidence": {"original_claim_ref": "SC-2026-000463", "patient_ref": "31c24251f2c7be1a...", "admit_date": "2026-10-10", "package_code": 102}
    }
  ],
  "breakdown": {"hospital": 0, "duplicate": 35, "billing": 0, "clinical": 0, "pattern": 0},
  "recommended_action": "STANDARD_REVIEW",
  "analysis_hash": "0x1e5efcab7d99347f1a45be3f4fa1c4b404a5f94fae89a202803de1329fc9b97d"
}
```

---

## 5. Contract Conflicts Logged & Resolved

1. **Solidity Custom Error Names (`blockchain-integration.md` vs `SehatChainRegistry.json`)**:
   - *Conflict:* `blockchain-integration.md` listed `AmountExceedsPackageRate`, `ClaimAlreadyExists`, `InvalidStatusTransition`. The compiled ABI `blockchain/abi/SehatChainRegistry.json` defines `AmountAboveRate`, `ClaimExists`, `InvalidTransition`, `ClaimNotFound`, `HospitalNotRegistered`, `InvalidDecision`, `UnknownPackage`, `ZeroValue`.
   - *Resolution:* Followed the contract ABI (`tx_manager.py` `SOLIDITY_ERROR_MAP` and `core/errors.py` use `AMOUNT_ABOVE_RATE`, `CLAIM_EXISTS`, `INVALID_TRANSITION`).
2. **Missing `blockchain/deployments/localhost.json`**:
   - *Observation:* `blockchain/deployments/localhost.json` does not exist yet and no local Hardhat node was running on `127.0.0.1:8545`.
   - *Resolution:* Backend degrades gracefully (`CONTRACT_ADDRESS` optional in dev, `FAILED` tx row persisted with clear `CHAIN_UNAVAILABLE` error, integration test `test_hardhat_live_node_health` skips cleanly when node is offline).

---

## 6. Notes for Dev 1 (Frontend)

- `POST /api/claims` returns **HTTP `201`** (or `200` on `Idempotency-Key` replay) with `data.patient_verification_secret` returned once on initial creation.
- `POST /api/claims/{id}/verify` returns `data.verdict` in `{"VERIFIED", "MISMATCH", "CHAIN_UNAVAILABLE"}` along with `recomputed_fingerprint`, `stored_fingerprint`, and `on_chain_fingerprint`.
- `GET /api/claims/{id}/analysis` includes `patient_summary` (English) and `patient_summary_ur` (Urdu).
