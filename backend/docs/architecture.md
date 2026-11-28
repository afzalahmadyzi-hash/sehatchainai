# SehatChain AI — Backend Architecture & Interaction Design

## Layered System Architecture

The backend implements a clean three-tier enterprise architecture enforcing strict separation of concerns, transactional safety, and complete decoupling of blockchain and AI operations:

```
[ HTTP Requests / Clients ]
           │
           ▼
┌────────────────────────────────────────────────────────┐
│ 1. API Presentation Layer (app/api/v1/)                │
│    FastAPI Routers • Role Dependency Guards • Envelope  │
│    Request Validation (Pydantic v2) • Idempotency      │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ 2. Domain & Application Services Layer (app/services/) │
│    ClaimsService • HospitalService • AuditorService    │
│    PatientRelayerService • VerificationService         │
└────────────┬─────────────────────────────┬─────────────┘
             │                             │
             ▼                             ▼
┌───────────────────────────┐ ┌───────────────────────────┐
│ 3A. AI Forensics & Logic  │ │ 3B. Web3 & Keystore       │
│     Rules Engine (app/ai) │ │     Blockchain Gateway    │
│     ML Scorer (XGBoost)   │ │     (app/blockchain)      │
│     LangGraph Orchestrator│ │     Nonce Mutex & Retries │
│     Groq LLM Explainer    │ │     Avalanche RPC Client  │
└────────────┬──────────────┘ └────────────┬──────────────┘
             │                             │
             └──────────────┬──────────────┘
                            ▼
┌────────────────────────────────────────────────────────┐
│ 4. Data Persistence Layer (app/db/, app/models/)       │
│    SQLAlchemy 2 Async/Sync Sessions • SQLite Database  │
│    Immutable Audit Logs • Versioned Analyses           │
└────────────────────────────────────────────────────────┘
```

---

## Directory Structure Layout

```
backend/
├── docs/                                      # Phase 0 architectural documentation
│   ├── requirements.md                       # Functional, non-functional & security specs
│   ├── architecture.md                       # Layered design, sequence diagrams & error codes
│   ├── database-schema.md                    # Database ERD, table specs & immutability rules
│   ├── api-contract.md                       # REST API specification & request/response samples
│   ├── openapi-draft.yaml                    # Machine-readable OpenAPI 3.1 specification
│   ├── ai-architecture.md                    # Heuristic rules, Kaggle ML model & Groq explainer
│   ├── langgraph-workflow.md                 # StateGraph nodes, failure handling & switch
│   ├── blockchain-integration.md             # Web3.py client, signing keystore & encodings
│   └── data-generation.md                    # Synthetic benchmark generator spec (Seed 42)
├── app/
│   ├── api/                                  # Presentation tier: FastAPI APIRouters
│   │   ├── deps.py                           # Current user, DB session, role checkers
│   │   ├── routers/                          # auth, claims, hospitals, packages, patient, etc.
│   │   └── middleware.py                     # Idempotency, request_id, JSON logging
│   ├── core/                                 # Security, settings, encoding utilities
│   │   ├── config.py                         # Pydantic SettingsConfigDict
│   │   ├── security.py                       # JWT generation, bcrypt hashing
│   │   ├── encoding.py                       # HMAC-SHA256, canonical JSON, bytes32
│   │   └── logging.py                        # Structured JSON logger with PII sanitization
│   ├── db/                                   # Database engine & session factories
│   │   └── session.py                        # SQLAlchemy SessionLocal, get_db
│   ├── models/                               # SQLAlchemy 2 Declarative ORM models
│   │   └── entities.py                       # User, Hospital, Package, Claim, etc.
│   ├── schemas/                              # Pydantic v2 schemas & envelopes
│   │   └── contract.py                       # ResponseEnvelope, ClaimCreate, DecisionCreate
│   ├── services/                             # Business domain logic
│   │   ├── claims_service.py                 # Registration, validation, querying
│   │   ├── auditor_service.py                # Decision hashing, audit trail
│   │   └── patient_service.py                # Verification tokens, dispute relayer
│   ├── ai/                                   # AI & Forensic Rules Engine
│   │   ├── rules.py                          # 9 deterministic fraud checks
│   │   ├── ml_scorer.py                      # Provider-level XGBoost/IsolationForest model
│   │   ├── aggregator.py                     # Category max, sum, score clamping
│   │   └── explainer.py                      # Groq LLM summary generator with fallback
│   ├── workflows/                            # Workflow orchestration
│   │   └── claim_workflow.py                 # LangGraph StateGraph & deterministic fallback
│   └── blockchain/                           # Avalanche Web3 Integration
│       ├── client.py                         # Web3 provider, contract abstraction
│       ├── keystore.py                       # Secure wallet key management per role
│       └── nonce_manager.py                  # Thread-safe nonce mutex lock
├── requirements.txt                          # Python dependencies
└── main.py                                   # Application entrypoint
```

---

## Background Task & Worker Strategy

Blockchain writes (`registerClaim`, `recordAnalysis`, `recordDecision`, `recordPatientResponse`) require network I/O, gas estimation, signature broadcasting, and block inclusion polling. To guarantee $p95 < 300\text{ms}$ on HTTP responses, blockchain and AI operations are processed asynchronously:

1. **Synchronous Ingestion:**
   - Client calls `POST /api/claims`.
   - Backend validates rules, computes `patient_ref` and canonical `fingerprint`.
   - Inserts record into `claims` (status: `1 SUBMITTED`) and `blockchain_transactions` (status: `PENDING`).
   - Commits transaction to SQLite.
   - Enqueues background job via `FastAPI.BackgroundTasks` or local worker loop.
   - Returns immediate HTTP 201 response with `claim_id` and `blockchain_status: "PENDING"`.
2. **Background Execution Pipeline:**
   - **Step A:** Worker acquires wallet nonce lock and broadcasts on-chain transaction (`registerClaim`).
   - **Step B:** Worker polls for receipt (up to 30s). Upon receipt status `1`, marks tx `CONFIRMED`.
   - **Step C:** Worker triggers AI Analysis Pipeline (`claim_workflow`).
   - **Step D:** AI calculates risk score, stores versioned analysis in SQLite, and broadcasts `recordAnalysis` using `AGENT_ROLE`.
3. **Resilience & Retry:**
   - If Avalanche RPC is offline, transaction row remains `PENDING` with `retry_count += 1`.
   - Scheduled task sweeps stale `PENDING` transactions older than 60 seconds and verifies on-chain state via view call `getClaim` before broadcasting a duplicate transaction.

---

## Error Model & Catalogue

### Standardized Response Envelopes

#### Success Envelope (HTTP 200 / 201)
```json
{
  "data": { ... },
  "meta": {
    "page": 1,
    "size": 20,
    "total": 1,
    "request_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
  }
}
```

#### Error Envelope (HTTP 4xx / 5xx)
```json
{
  "error": {
    "code": "AMOUNT_EXCEEDS_PACKAGE_RATE",
    "message": "Claim amount PKR 75,000 exceeds package ceiling of PKR 60,000.",
    "request_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
  }
}
```

### Complete Error Code Catalogue

| Error Code | HTTP Status | Description / Cause | Trigger Condition |
|---|---|---|---|
| `UNAUTHORIZED` | 401 | Missing or invalid Bearer JWT token | Request to protected route without header |
| `INVALID_CREDENTIALS` | 401 | Incorrect email or password | `POST /auth/login` check fails |
| `FORBIDDEN` | 403 | Authenticated role lacks permission for endpoint | Hospital user calls auditor endpoint |
| `ACCOUNT_DISABLED` | 403 | User account deactivated | `user.is_active == false` |
| `CLAIM_NOT_FOUND` | 404 | Claim UUID or Ref does not exist | `GET /claims/{id}` yields 0 rows |
| `HOSPITAL_NOT_FOUND` | 404 | Target hospital ID does not exist | `GET /hospitals/{id}` yields 0 rows |
| `PACKAGE_NOT_FOUND` | 404 | Package code not recognized (101–115) | Unknown package selected |
| `ANALYSIS_NOT_FOUND` | 404 | No AI analysis generated yet for claim | `GET /claims/{id}/analysis` on unscored claim |
| `HOSPITAL_ALREADY_EXISTS` | 400 | Hospital wallet address already enrolled | Wallet address already in `hospitals` table |
| `AMOUNT_EXCEEDS_PACKAGE_RATE` | 400 | Claimed amount exceeds illustrative ceiling | `amount_pkr > package.rate_pkr` |
| `INVALID_DATES` | 400 | Discharge date is before admit date | `discharge_date < admit_date` |
| `INVALID_DECISION` | 400 | Decision code outside {3, 4, 5} | Decision not in {APPROVED, REJECTED, ESCALATED} |
| `INVALID_STATUS_TRANSITION` | 400 | Attempted illegal state transition | E.g. Auditor tries to decide a `SUBMITTED` claim |
| `RESPONSE_ALREADY_RECORDED` | 400 | Patient confirmation already recorded | `has_patient_response == true` |
| `IDEMPOTENCY_CONFLICT` | 409 | Request key matches in-progress transaction | Concurrent request with same `Idempotency-Key` |
| `VALIDATION_ERROR` | 422 | Pydantic schema validation failure | Missing required fields, bad regex |
| `CHAIN_UNAVAILABLE` | 503 | Avalanche RPC node unreachable or timed out | Web3 connection timeout |
| `CHAIN_REVERTED` | 500 | On-chain EVM execution reverted | Custom error thrown by Solidity contract |
| `INTERNAL_ERROR` | 500 | Unhandled server exception | Database lock, unexpected crash |

---

## Detailed Sequence Diagrams

### 1. Submit Claim Sequence (`POST /api/claims`)

```mermaid
sequenceDiagram
    autonumber
    actor Hospital as Hospital User
    participant API as Claims API
    participant Core as Encoding Engine
    participant DB as SQLite DB
    participant Worker as Background Worker
    participant Chain as Avalanche C-Chain

    Hospital->>API: POST /api/claims (Idempotency-Key, payload)
    API->>API: Validate schema & Check amount <= rate
    API->>Core: compute_patient_ref(cnic), compute_family_ref(family_cnic)
    Core-->>API: patient_ref, family_ref (Hex64)
    API->>Core: compute_claim_fingerprint(10 fields)
    Core-->>API: fingerprint (bytes32)
    API->>DB: INSERT claims (status=1 SUBMITTED)
    API->>DB: INSERT blockchain_transactions (status=PENDING)
    API->>Worker: Enqueue chain registration & AI analysis
    API-->>Hospital: HTTP 201 Created (claim_id, status=1, tx=PENDING)
    Worker->>Chain: registerClaim(claimId, packageCode, amountPkr, fingerprint)
    Chain-->>Worker: Tx Receipt (Block included)
    Worker->>DB: UPDATE blockchain_transactions (status=CONFIRMED, tx_hash)
```

### 2. AI Forensic Analysis Sequence (`POST /api/claims/{id}/analyze`)

```mermaid
sequenceDiagram
    autonumber
    participant Worker as AI Pipeline Worker
    participant DB as SQLite DB
    participant Engine as Rules Engine & ML
    participant Groq as Groq LLM API
    participant Core as Encoding Engine
    participant Chain as Avalanche C-Chain

    Worker->>DB: Fetch claim & hospital billing history
    Worker->>Engine: Evaluate 9 Rules + XGBoost Provider Model
    Engine-->>Worker: flags, breakdown, risk_score (0-100), risk_level
    Worker->>Groq: Generate summaries (flags only, NO PII)
    Groq-->>Worker: { summary_en, summary_ur }
    Worker->>Core: compute_analysis_hash(canonical_json(analysis))
    Core-->>Worker: analysisHash (bytes32)
    Worker->>DB: INSERT claim_ai_analyses (version=V+1, analysisHash)
    alt risk_score >= 80
        Worker->>DB: UPDATE claims (status=5 ESCALATED)
    else risk_score < 80
        Worker->>DB: UPDATE claims (status=2 UNDER_REVIEW)
    end
    Worker->>Chain: recordAnalysis(claimId, riskScore, analysisHash) [AGENT_ROLE]
    Chain-->>Worker: Tx Confirmed
    Worker->>DB: UPDATE blockchain_transactions (CONFIRMED)
```

### 3. Human Auditor Decision Sequence (`POST /api/claims/{id}/decisions`)

```mermaid
sequenceDiagram
    autonumber
    actor Auditor as Certified Auditor
    participant API as Auditor API
    participant DB as SQLite DB
    participant Core as Encoding Engine
    participant Chain as Avalanche C-Chain

    Auditor->>API: POST /claims/{id}/decisions (decision=3|4|5, reason_text)
    API->>DB: Fetch claim current status
    API->>API: Verify valid transition (Current must be 2 or 5 for Approve/Reject)
    API->>Core: compute_reason_hash(claim_id, decision, reason_text)
    Core-->>API: reasonHash (bytes32)
    API->>Chain: recordDecision(claimId, decision, reasonHash) [AUDITOR_ROLE]
    Chain-->>API: Tx Confirmed
    API->>DB: UPDATE claims (status=decision)
    API->>DB: INSERT claim_audit_logs (actor=auditor, from_status, to_status, reasonHash)
    API->>DB: INSERT blockchain_transactions (status=CONFIRMED, tx_hash)
    API-->>Auditor: HTTP 200 OK (decision recorded, status updated)
```

### 4. Patient Verification & Dispute Sequence (`POST /api/patient/respond`)

```mermaid
sequenceDiagram
    autonumber
    actor Patient as Citizen
    participant API as Patient Portal API
    participant Core as Encoding Engine
    participant DB as SQLite DB
    participant Chain as Avalanche C-Chain

    Patient->>API: POST /patient/respond (claim_id, confirmed=false)
    API->>DB: Fetch claim
    API->>DB: UPDATE claims (patient_confirmed=false, status=5 ESCALATED)
    API->>DB: INSERT claim_audit_logs (action="PATIENT_DISPUTE", to_status=5)
    API->>Chain: recordPatientResponse(claimId, confirmed=false) [RELAYER_ROLE]
    Chain-->>API: Tx Confirmed (Contract auto-escalates claim on-chain)
    API->>DB: INSERT blockchain_transactions (CONFIRMED)
    API-->>Patient: HTTP 200 OK (Dispute recorded, claim escalated to Auditor)
```

### 5. Independent Cryptographic Integrity Verification Sequence (`POST /api/claims/{id}/verify`)

```mermaid
sequenceDiagram
    autonumber
    actor Verifier as Public Verifier / Auditor
    participant API as Verification API
    participant DB as SQLite DB
    participant Core as Encoding Engine
    participant Chain as Avalanche C-Chain

    Verifier->>API: POST /claims/{id}/verify (optional: local_fingerprint)
    API->>DB: Fetch claim 10 immutable canonical fields
    API->>Core: compute_claim_fingerprint(10 fields)
    Core-->>API: computed_fingerprint (bytes32)
    API->>Chain: verifyClaim(claimId, computed_fingerprint) [View Call]
    Chain-->>API: bool (true = on-chain match, false = mismatch)
    API-->>Verifier: HTTP 200 OK { on_chain: bool, fingerprint_match: bool, computed_fingerprint, stored_fingerprint }
```
