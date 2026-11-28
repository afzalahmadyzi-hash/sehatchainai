# SehatChain AI — Backend & AI Final Report

## 1. Architecture Summary

SehatChain AI's backend (`FastAPI` + `SQLAlchemy 2` + `SQLite` + `LangGraph` + `XGBoost` + `Web3.py`) provides:
- **Zero-PII Cryptography (`app/services/fingerprint.py`)**: Pseudonymous `patient_ref` / `family_ref` (`HMAC-SHA256`), canonical JSON SHA-256 `fingerprint`, `analysisHash`, `reasonHash`, and `to_bytes32` UUID encoding.
- **Dual Investigation Pipeline (`WORKFLOW_ENGINE=langgraph|simple`)**:
  - `app/workflows/langgraph_investigation.py`: 11-node typed `StateGraph` (`load` → `validate` → `duplicate` → `billing` → `clinical` → `hospital` → `pattern` → `score` → `explain` → `persist` → `chain_record` → `END`), with conditional short-circuit on tampered fingerprints, `ANALYSIS_INCOMPLETE` fault-tolerance, and per-node `node_trace` timings.
  - Both `langgraph` and `simple` engines produce identical risk scores across all 9 demo claims.
- **Transaction Reliability (`app/blockchain/`)**: Per-wallet nonce mutexes, EIP-1559 fees, +20% gas buffer, 60s receipt timeout, `getClaim` state check before retry, Solidity custom-error decoding, and `PENDING` → `CONFIRMED`/`FAILED` persistence.
- **Security Hardening**: 60-min JWTs, bcrypt passwords, in-memory login rate limiter, `FRONTEND_ORIGIN` CORS, 2 MB `MaxBodySizeMiddleware`, `PIIRedactionFilter` on structured JSON logs, and zero-PII Groq prompts with 5s timeout + bilingual template fallback.

---

## 2. Measured ML Metrics (`ml/artifacts/metrics.json`)

Trained on the Kaggle Healthcare Provider Fraud Detection dataset (`5,410` providers; `4,328` train / `1,082` test; `9.33%` positive rate):

| Model | ROC-AUC | PR-AUC | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|
| **XGBoost (`scale_pos_weight=9.6864`)** | **0.9567** | **0.7365** | 0.4815 | **0.9010** | **0.6276** |
| **Isolation Forest (Baseline)** | 0.8584 | — | 0.3833 | 0.4554 | 0.4163 |

> **Domain Caveat:** The supervised XGBoost model is trained on **US Medicare** provider claims data (`rohitrox/healthcare-provider-fraud-detection-analysis`), not KP Sehat Card records. To prevent domain shift from over-riding local policy, the ML pattern score is capped at `30` points inside the deterministic category-max aggregation pipeline.

---

## 3. Sample Analysis JSON (3 Demo Claims)

- **D-1 (`SC-2026-000101` — Clean):** `risk_score: 0`, `risk_level: "LOW"`, `flags: []`, `recommended_action: "APPROVE_RECOMMENDED"`, `analysis_hash: "0xa32e26b941487ccba672707b31be9d6977452370e37fe6e3526e71fe2cf6a88a"`
- **D-2 (`SC-2026-000102` — Short-Stay Surgical Upcoding):** `risk_score: 30`, `risk_level: "MEDIUM"`, `flags: ["DISPROPORTIONATE_SHORT_STAY", "STAY_DURATION_ANOMALY"]`, `breakdown: {"billing": 15, "clinical": 15}`, `analysis_hash: "0xca09730a599bf74df8bcb4e7afb28f5d17ff2218425e8e799da65ca6fe190cc5"`
- **D-4 (`SC-2026-000104` — Duplicate / Overlapping Admission):** `risk_score: 35`, `risk_level: "MEDIUM"`, `flags: ["OVERLAPPING_ADMISSION", "EXACT_DUPLICATE_CLAIM"]`, `breakdown: {"duplicate": 35}`, `analysis_hash: "0x1e5efcab7d99347f1a45be3f4fa1c4b404a5f94fae89a202803de1329fc9b97d"`

---

## 4. Environment Variables, Demo Accounts & Commands

- **Key Env Vars (`backend/.env.example`):** `WORKFLOW_ENGINE=langgraph`, `CHAIN_PROFILE=local|fuji`, `DEMO_MODE=false|true`, `DATABASE_URL`, `JWT_SECRET`, `PATIENT_REF_SECRET`, `GROQ_API_KEY`, `RPC_URL`, `CHAIN_ID`, `CONTRACT_ADDRESS`, `ABI_PATH`, `AGENT_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY`, `AUDITOR_PRIVATE_KEY`, `HOSPITAL_KEYS_JSON`, `FRONTEND_ORIGIN`.
- **Demo Accounts:**
  - Admin: `admin@sehatchain.gov.pk` / `Admin@2026!`
  - Auditor: `auditor@sehatchain.gov.pk` / `Auditor@2026!`
  - Hospitals: `kth@sehatchain.gov.pk`, `lrh@sehatchain.gov.pk`, `hmc@sehatchain.gov.pk`, `pic@sehatchain.gov.pk` / `Hospital@2026!`
- **Commands:**
  ```bash
  cd backend
  uvicorn app.main:app --reload
  python scripts/preflight.py --profile local
  python scripts/run_demo.py --profile local
  python scripts/tamper_demo.py
  pytest -m "not integration and not fuji" --cov=app.services --cov=app.ai
  pytest -m integration
  ```

---

## 5. Known Limits

1. SQLite single-writer concurrency under heavy production load (appropriate for hackathon/demo; swap to PostgreSQL for province-wide scale).
2. `blockchain/deployments/fuji.json` is not yet present because Fuji wallets have not been funded; Fuji tests (`@pytest.mark.fuji`) skip cleanly until `CHAIN_PROFILE=fuji` and `fuji.json` are configured.
3. Custodial demo hospital keys in `hospital_keys.json` are for local/testnet demo convenience only.
