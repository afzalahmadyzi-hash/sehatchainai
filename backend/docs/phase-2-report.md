# SehatChain AI — Backend & AI Phase 2 Report

**Role:** Principal Backend & AI Engineer  
**Scope:** `backend/` only  

---

## 1. Phase 2 Deliverables Implemented

- **LangGraph Investigation (`app/workflows/langgraph_investigation.py`)**:
  - 11-node typed `StateGraph` (`load -> validate -> duplicate -> billing -> clinical -> hospital -> pattern -> score -> explain -> persist -> chain_record -> END`), with conditional short-circuit (`validate` fail -> `persist` -> `END`), `ANALYSIS_INCOMPLETE` error-handling, per-node timing logs, and `node_trace` exposed on `GET /api/claims/{id}/analysis`.
  - `WORKFLOW_ENGINE=langgraph|simple` toggle verified to produce identical scores on all 9 demo claims.
- **Fuji & Transaction Reliability**:
  - `CHAIN_PROFILE=local|fuji` auto-loading `blockchain/deployments/<profile>.json`, `startup_check()`, `/api/health` reporting `profile`, `block_number`, `balances_status`.
  - `TransactionManager`: EIP-1559 fee support, +20% gas buffer, nonce-too-low / underpriced replacement retry, 60s timeout, `getClaim` state check before retry, and `retry_pending_or_failed_transactions`.
- **Finalized Endpoints & Security**:
  - `POST /api/claims` persists `PENDING` tx synchronously; `POST /api/claims/{id}/verify` returns `result` (`VERIFIED`/`MISMATCH`/`NOT_ON_CHAIN`), `local_fingerprint`, `chain_fingerprint`; `GET /api/claims/{id}/blockchain` includes `explorer_url`; `GET /api/dashboard/summary` includes `pkr_under_review`, `pkr_escalated`, `pkr_approved`, `pkr_rejected`, `top_5_risky_hospitals`; `POST /api/admin/demo/reset` gated by `DEMO_MODE=true`.
  - `MaxBodySizeMiddleware` (2 MB limit -> `413 PAYLOAD_TOO_LARGE`), `PIIRedactionFilter`, and zero-PII Groq prompt verified.
- **Demo Tooling (`backend/scripts/`)**: `preflight.py`, `run_demo.py`, `tamper_demo.py`.

---

## 2. Verification & `run_demo.py` Output (Local Hardhat Node)

- **Unit + LangGraph + Security Tests:** 23 passed (including 6 new LangGraph/security tests), **92% coverage** on `app.services` and `app.ai`.
- **E2E Integration (`pytest -m integration` against live local Hardhat):** **2 passed in 18.85s**.
- **`preflight.py --profile local`:** `PREFLIGHT VERDICT: GO`
- **`run_demo.py --profile local` Output:**
  ```
  [D-1] SC-2026-000101 (CLEAN) -> score=0 (LOW) status=2 explorer=local
  [D-2] SC-2026-000102 (UPCODING_SHORT_STAY) -> score=30 (MEDIUM) status=2 explorer=local
  [D-3] SC-2026-000103 (CLEAN) -> score=0 (LOW) status=2 explorer=local
  [D-4] SC-2026-000104 (DUPLICATE_ADMISSION) -> score=35 (MEDIUM) status=2 explorer=local
  [D-5] SC-2026-000105 (UNREGISTERED_HOSPITAL) -> score=40 (MEDIUM) status=2 explorer=local
  [D-6] SC-2026-000106 (CLEAN) -> score=0 (LOW) status=2 explorer=local
  [D-7] SC-2026-000107 (DX_MISMATCH) -> score=25 (LOW) status=2 explorer=local
  [D-8] SC-2026-000108 (VOLUME_SPIKE) -> score=25 (LOW) status=2 explorer=local
  [D-9] SC-2026-000109 (FAMILY_LIMIT) -> score=30 (MEDIUM) status=2 explorer=local
  ```
- **`tamper_demo.py` Output:**
  ```
  1. Original amount for SC-2026-000101: PKR 48,000
  2. Tampered DB amount -> PKR 98,000
  3. Verification result after tamper: result=MISMATCH verdict=MISMATCH
  4. Restored original amount -> result=VERIFIED verdict=VERIFIED
  ```

---

## 3. Fuji Live Execution Status

`CHAIN_PROFILE=fuji` and `@pytest.mark.fuji` are implemented, but live Fuji execution (`preflight.py --profile fuji`, `run_demo.py --profile fuji`) is pending funded Fuji wallets and `blockchain/deployments/fuji.json`.
