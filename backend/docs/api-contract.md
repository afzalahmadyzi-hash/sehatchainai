# SehatChain AI — API Contract & Endpoint Specifications

Prefix: `/api`  
Standard Envelope: `{"data": ..., "meta": ...}` or `{"error": {"code": "...", "message": "...", "request_id": "..."}}`  
Lists: `?page=1&size=20&filters...`

---

## Role Scoping & Access Control Rules

1. **ADMIN Role:** Can manage hospitals (`POST /hospitals`), access system diagnostics (`/health`), view macro stats (`/dashboard/summary`), and inspect any claim without restrictions.
2. **HOSPITAL Role:** Strictly scoped to claims where `hospital_id == current_user.hospital_id`. Attempting to query another hospital's claim returns HTTP 404. Can register claims for their assigned facility.
3. **AUDITOR Role:** Global read access to claims queue. Exclusive permission to record final decisions (`POST /claims/{id}/decisions`). Blocked from submitting new claims on behalf of hospitals.
4. **PATIENT (Citizen):** Public access to `/patient/verify` with 13-digit CNIC. Receives only pseudonymous fields with plain summaries. Does not see internal hospital keys, raw diagnosis text, or audit notes.
5. **PUBLIC (Verifier):** Unauthenticated access to `/claims/{id}/verify`. Can audit on-chain hash match without revealing patient or hospital operational data.

---

## Endpoint Catalogue

### 1. `POST /api/auth/login`
- **Role:** Public
- **Request Body:**
  ```json
  {
    "email": "kth@sehatchain.gov.pk",
    "password": "Hospital@2026!"
  }
  ```
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "token_type": "bearer",
      "role": "HOSPITAL",
      "hospital_id": "11111111-1111-1111-1111-111111111111",
      "email": "kth@sehatchain.gov.pk"
    },
    "meta": { "request_id": "c1f7a2b9-9231-4822-8d72-9103e5c91032" }
  }
  ```
- **Error Codes:** `401 INVALID_CREDENTIALS`, `403 ACCOUNT_DISABLED`

---

### 2. `GET /api/auth/me`
- **Role:** Authenticated (`ADMIN`, `HOSPITAL`, `AUDITOR`)
- **Headers:** `Authorization: Bearer <token>`
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "id": "e9b21045-8123-4122-8172-109283746192",
      "email": "kth@sehatchain.gov.pk",
      "role": "HOSPITAL",
      "hospital_id": "11111111-1111-1111-1111-111111111111",
      "is_active": true
    }
  }
  ```

---

### 3. `GET /api/hospitals`
- **Role:** `ADMIN`, `AUDITOR`
- **Query Params:** `page=1`, `size=50`
- **Response (HTTP 200):**
  ```json
  {
    "data": [
      {
        "id": "11111111-1111-1111-1111-111111111111",
        "name": "Khyber Teaching Hospital (KTH)",
        "wallet_address": "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
        "registration_status": "ACTIVE",
        "created_at": "2026-11-20T08:00:00.000Z"
      }
    ],
    "meta": { "page": 1, "size": 50, "total": 1, "pages": 1 }
  }
  ```

---

### 4. `POST /api/hospitals`
- **Role:** `ADMIN`
- **Request Body:**
  ```json
  {
    "name": "Lady Reading Hospital (LRH)",
    "wallet_address": "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
  }
  ```
- **Response (HTTP 201):**
  ```json
  {
    "data": {
      "id": "22222222-2222-2222-2222-222222222222",
      "name": "Lady Reading Hospital (LRH)",
      "wallet_address": "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc",
      "registration_status": "ACTIVE",
      "created_at": "2026-11-24T10:00:00.000Z"
    }
  }
  ```
- **Error Codes:** `400 HOSPITAL_ALREADY_EXISTS`, `403 FORBIDDEN`

---

### 5. `GET /api/packages`
- **Role:** Public / Authenticated
- **Response (HTTP 200):**
  ```json
  {
    "data": [
      {
        "code": 101,
        "name": "Appendectomy",
        "icd_code": "K35",
        "rate_pkr": 60000,
        "description": "Surgical removal of the appendix"
      },
      {
        "code": 102,
        "name": "Cholecystectomy",
        "icd_code": "K80",
        "rate_pkr": 80000,
        "description": "Surgical removal of the gallbladder"
      }
    ],
    "meta": { "total": 15 }
  }
  ```

---

### 6. `POST /api/claims`
- **Role:** `HOSPITAL`
- **Headers:** `Idempotency-Key: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d`
- **Request Body (NO PII transmitted on-chain):**
  ```json
  {
    "cnic_digits": "1730112345671",
    "family_digits": "1730198765431",
    "package_code": 101,
    "diagnosis_code": "K35",
    "procedure_details": "Laparoscopic appendectomy with uneventful recovery.",
    "admit_date": "2026-11-20",
    "discharge_date": "2026-11-23",
    "claim_amount_pkr": 48000,
    "document_hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  }
  ```
- **Response (HTTP 201):**
  ```json
  {
    "data": {
      "claim_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      "claim_ref": "SC-2026-000101",
      "hospital_id": "11111111-1111-1111-1111-111111111111",
      "patient_ref": "b3e21894a82173f4c0291e923847a19283746501928374650192837465019283",
      "family_ref": "a1c2384910293847561029384756102938475610293847561029384756102938",
      "package_code": 101,
      "diagnosis_code": "K35",
      "procedure_details": "Laparoscopic appendectomy with uneventful recovery.",
      "admit_date": "2026-11-20",
      "discharge_date": "2026-11-23",
      "claim_amount_pkr": 48000,
      "document_hash": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "status": 1,
      "risk_score": 0,
      "risk_level": "LOW",
      "fingerprint": "0x3f7b8c0e1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d",
      "patient_confirmed": null,
      "created_at": "2026-11-20T09:00:00.000Z",
      "updated_at": "2026-11-20T09:00:00.000Z"
    }
  }
  ```
- **Error Codes:** `400 AMOUNT_EXCEEDS_PACKAGE_RATE`, `400 INVALID_DATES`, `400 NO_HOSPITAL_ATTACHED`, `409 IDEMPOTENCY_CONFLICT`

---

### 7. `GET /api/claims`
- **Role:** `HOSPITAL` (scoped to facility), `AUDITOR` (all), `ADMIN` (all)
- **Query Params:** `page=1`, `size=20`, `status=2`, `risk_level=HIGH`
- **Response (HTTP 200):**
  ```json
  {
    "data": [
      {
        "claim_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "claim_ref": "SC-2026-000101",
        "hospital_id": "11111111-1111-1111-1111-111111111111",
        "patient_ref": "b3e21894a82173f4...",
        "family_ref": "a1c2384910293847...",
        "package_code": 101,
        "diagnosis_code": "K35",
        "procedure_details": "Laparoscopic appendectomy...",
        "admit_date": "2026-11-20",
        "discharge_date": "2026-11-23",
        "claim_amount_pkr": 48000,
        "document_hash": "e3b0c442...",
        "status": 2,
        "risk_score": 15,
        "risk_level": "LOW",
        "fingerprint": "0x3f7b8c0e...",
        "patient_confirmed": true,
        "created_at": "2026-11-20T09:00:00.000Z",
        "updated_at": "2026-11-20T09:05:00.000Z"
      }
    ],
    "meta": { "page": 1, "size": 20, "total": 1, "pages": 1 }
  }
  ```

---

### 8. `GET /api/claims/{id}`
- **Role:** Authenticated (`HOSPITAL` if owner, `AUDITOR`, `ADMIN`)
- **Path Param:** `{id}` (UUID or `claim_ref`)
- **Response (HTTP 200):** Single `ClaimResponse` object in `data` envelope.
- **Error Codes:** `404 CLAIM_NOT_FOUND`

---

### 9. `POST /api/claims/{id}/analyze`
- **Role:** Background AI Worker / `AUDITOR` on-demand
- **Path Param:** `{id}`
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "claim_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      "version": 1,
      "risk_score": 95,
      "risk_level": "CRITICAL",
      "flags": [
        {
          "code": "EXCEEDS_PACKAGE_CAP",
          "severity": "CRITICAL",
          "weight": 50,
          "description": "Claim amount PKR 95,000 exceeds package authorized ceiling of PKR 55,000."
        },
        {
          "code": "SAME_DAY_MAJOR_SURGERY",
          "severity": "HIGH",
          "weight": 35,
          "description": "Major surgery discharged in 0 days."
        }
      ],
      "breakdown": {
        "base_score": 15,
        "flags_triggered": 2,
        "duration_days": 0
      },
      "patient_summary": "Disputed claim: Billed for C-Section at unauthorized rate of PKR 95,000.",
      "auditor_summary": "CRITICAL: Severe upcoding and stay duration anomaly. Automatically escalated.",
      "analysis_hash": "0x7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b",
      "created_at": "2026-11-22T10:00:00.000Z"
    }
  }
  ```

---

### 10. `GET /api/claims/{id}/analysis`
- **Role:** `AUDITOR`, `ADMIN`
- **Path Param:** `{id}`
- **Response (HTTP 200):** Latest versioned `ClaimAnalysisResponse`.
- **Error Codes:** `404 ANALYSIS_NOT_FOUND`

---

### 11. `POST /api/claims/{id}/decisions`
- **Role:** `AUDITOR` ONLY (Contract enforces `AUDITOR_ROLE`)
- **Path Param:** `{id}`
- **Request Body:**
  ```json
  {
    "decision": 4,
    "reason_text": "Forensic bed census and patient dispute confirmed ghost patient admission."
  }
  ```
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "claim_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      "decision": 4,
      "reason_hash": "0x4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c",
      "tx_hash": "0x8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b",
      "blockchain_status": "CONFIRMED"
    }
  }
  ```
- **Error Codes:** `400 INVALID_DECISION`, `400 INVALID_STATUS_TRANSITION`, `403 FORBIDDEN`

---

### 12. `POST /api/claims/{id}/verify`
- **Role:** Public / Auditor / Verifier
- **Path Param:** `{id}`
- **Request Body (Optional):**
  ```json
  {
    "fingerprint": "0x3f7b8c0e1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d"
  }
  ```
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "claim_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      "on_chain": true,
      "status": 2,
      "fingerprint_match": true,
      "stored_fingerprint": "0x3f7b8c0e1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d",
      "computed_fingerprint": "0x3f7b8c0e1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d"
    }
  }
  ```

---

### 13. `GET /api/claims/{id}/blockchain`
- **Role:** Authenticated / Public Verifier
- **Path Param:** `{id}`
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "claim_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      "transactions": [
        {
          "id": "tx-1",
          "tx_hash": "0x1234567890abcdef...",
          "status": "CONFIRMED",
          "method": "registerClaim",
          "block_number": 412098,
          "error_message": null,
          "created_at": "2026-11-20T09:01:00.000Z"
        }
      ],
      "on_chain_status": 2,
      "on_chain_risk_score": 15,
      "on_chain_fingerprint": "0x3f7b8c0e..."
    }
  }
  ```

---

### 14. `POST /api/patient/verify`
- **Role:** Public (Citizen)
- **Request Body:**
  ```json
  {
    "cnic_digits": "1730112345671"
  }
  ```
- **Response (HTTP 200):**
  ```json
  {
    "data": [
      {
        "claim_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        "claim_ref": "SC-2026-000101",
        "package_name": "Appendectomy",
        "admit_date": "2026-11-20",
        "discharge_date": "2026-11-23",
        "claim_amount_pkr": 48000,
        "status": 2,
        "patient_confirmed": true,
        "plain_summary": "Claim for Appendectomy (PKR 48,000) verified with normal inpatient stay."
      }
    ],
    "meta": { "total": 1 }
  }
  ```

---

### 15. `POST /api/patient/respond`
- **Role:** Public (Citizen via Backend Relayer)
- **Request Body:**
  ```json
  {
    "claim_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
    "confirmed": false
  }
  ```
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "claim_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      "confirmed": false,
      "status": 5,
      "blockchain_status": "CONFIRMED",
      "tx_hash": "0x5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b"
    }
  }
  ```

---

### 16. `POST /api/patient/complaints`
- **Role:** Public (Citizen)
- **Request Body:**
  ```json
  {
    "claim_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
    "complaint_type": "GHOST_PATIENT",
    "details": "I was never hospitalized at Lady Reading Hospital on this date. Please investigate."
  }
  ```
- **Response (HTTP 201):**
  ```json
  {
    "data": {
      "complaint_id": "d1e2f3a4-b5c6-7890-abcd-ef1234567890",
      "claim_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      "status": "OPEN",
      "message": "Complaint recorded and claim escalated for auditor investigation."
    }
  }
  ```

---

### 17. `GET /api/dashboard/summary`
- **Role:** `ADMIN`, `AUDITOR`, Public
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "total_claims": 1420,
      "submitted_claims": 240,
      "under_review_claims": 120,
      "escalated_claims": 45,
      "approved_claims": 980,
      "rejected_claims": 35,
      "total_amount_pkr": 148250000,
      "approved_amount_pkr": 94500000,
      "critical_risk_count": 45,
      "high_risk_count": 82,
      "medium_risk_count": 210,
      "low_risk_count": 1083,
      "recent_transactions": [
        {
          "id": "tx-1",
          "claim_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
          "tx_hash": "0x8a9b...",
          "status": "CONFIRMED",
          "method": "recordDecision",
          "created_at": "2026-11-24T09:30:00.000Z"
        }
      ]
    }
  }
  ```

---

### 18. `GET /api/health`
- **Role:** Public
- **Response (HTTP 200):**
  ```json
  {
    "data": {
      "status": "HEALTHY",
      "database": "CONNECTED",
      "blockchain_rpc": "CONNECTED",
      "timestamp": "2026-11-24T10:00:00.000Z"
    }
  }
  ```
