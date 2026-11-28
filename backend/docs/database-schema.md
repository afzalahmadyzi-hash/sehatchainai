# SehatChain AI — Database Schema & Data Integrity Model

This document specifies the SQLite database schema, constraints, indexing strategies, audit logging, and cryptographic immutability rules.

---

## Immutable Fingerprint Fields

The cryptographic integrity of SehatChain claims relies on a canonical SHA-256 fingerprint generated at registration time. The following **10 fields directly feed the fingerprint and become strictly immutable** immediately upon insertion:

1. `claim_id` (UUIDv4)
2. `hospital_id` (UUIDv4)
3. `patient_ref` (Hex64 HMAC-SHA256)
4. `family_ref` (Hex64 HMAC-SHA256)
5. `package_code` (Integer 101–115)
6. `diagnosis_code` (ICD-10 String)
7. `admit_date` (ISO UTC `YYYY-MM-DD`)
8. `discharge_date` (ISO UTC `YYYY-MM-DD`)
9. `claim_amount_pkr` (Integer, whole rupees)
10. `document_hash` (Hex64 SHA-256 of discharge document)

> **Immutability Invariant:** Any mutation to these 10 fields in SQLite causes an immediate cryptographic hash divergence against the Avalanche C-Chain contract, permanently failing `verifyClaim(claimId, fingerprint)` and triggering a `TAMPER MISMATCH` alert.

---

## Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    HOSPITALS ||--o{ USERS : "employs"
    HOSPITALS ||--o{ CLAIMS : "submits"
    PACKAGES ||--o{ CLAIMS : "categorizes"
    PATIENTS ||--o{ CLAIMS : "subject_of"
    CLAIMS ||--o{ CLAIM_AI_ANALYSES : "evaluated_by"
    CLAIMS ||--o{ CLAIM_AUDIT_LOGS : "tracked_by"
    CLAIMS ||--o{ BLOCKCHAIN_TRANSACTIONS : "anchored_by"
    CLAIMS ||--o{ PATIENT_VERIFICATION_TOKENS : "authorized_by"
    CLAIMS ||--o{ PATIENT_COMPLAINTS : "disputed_by"

    USERS {
        TEXT id PK "UUIDv4"
        TEXT email UK "VARCHAR(255)"
        TEXT password_hash "VARCHAR(255)"
        TEXT role "ADMIN | HOSPITAL | AUDITOR"
        TEXT hospital_id FK "UUIDv4, NULLABLE"
        INTEGER is_active "BOOLEAN, DEFAULT 1"
        TEXT created_at "ISO-8601 UTC"
    }

    HOSPITALS {
        TEXT id PK "UUIDv4"
        TEXT name "VARCHAR(255)"
        TEXT wallet_address UK "CHAR(42) LOWERCASE"
        TEXT registration_status "ACTIVE | SUSPENDED"
        TEXT created_at "ISO-8601 UTC"
    }

    PACKAGES {
        INTEGER code PK "101 to 115"
        TEXT name "VARCHAR(255)"
        TEXT icd_code "VARCHAR(50)"
        INTEGER rate_pkr "CHECK > 0"
        TEXT description "TEXT"
    }

    PATIENTS {
        TEXT id PK "UUIDv4"
        TEXT patient_ref UK "CHAR(64) HEX HMAC"
        TEXT family_ref "CHAR(64) HEX HMAC"
        TEXT created_at "ISO-8601 UTC"
    }

    CLAIMS {
        TEXT claim_id PK "UUIDv4"
        TEXT claim_ref UK "SC-2026-XXXXXX"
        TEXT hospital_id FK "UUIDv4"
        TEXT patient_ref "CHAR(64) HEX HMAC"
        TEXT family_ref "CHAR(64) HEX HMAC"
        INTEGER package_code FK "101-115"
        TEXT diagnosis_code "ICD-10"
        TEXT procedure_details "TEXT (OFF-CHAIN)"
        TEXT admit_date "CHAR(10) YYYY-MM-DD"
        TEXT discharge_date "CHAR(10) YYYY-MM-DD"
        INTEGER claim_amount_pkr "WHOLE RUPEES"
        TEXT document_hash "CHAR(64) SHA-256"
        INTEGER status "0-5 STATUS CODE"
        INTEGER risk_score "0-100"
        TEXT risk_level "LOW|MED|HIGH|CRIT"
        TEXT fingerprint "CHAR(66) 0x+HEX64"
        INTEGER patient_confirmed "NULLABLE BOOLEAN"
        TEXT created_at "ISO-8601 UTC"
        TEXT updated_at "ISO-8601 UTC"
    }

    CLAIM_AI_ANALYSES {
        TEXT id PK "UUIDv4"
        TEXT claim_id FK "UUIDv4"
        INTEGER version "1, 2, 3..."
        INTEGER risk_score "0-100"
        TEXT risk_level "LOW|MED|HIGH|CRIT"
        TEXT flags "JSON ARRAY"
        TEXT breakdown "JSON OBJECT"
        TEXT patient_summary "TEXT (URDU/ENGLISH)"
        TEXT auditor_summary "TEXT (TECHNICAL)"
        TEXT analysis_hash "CHAR(66) 0x+HEX64"
        TEXT created_at "ISO-8601 UTC"
    }

    CLAIM_AUDIT_LOGS {
        TEXT id PK "UUIDv4"
        TEXT claim_id FK "UUIDv4"
        TEXT action "VARCHAR(100)"
        TEXT actor_role "ADMIN|HOSPITAL|AUDITOR|AI_AGENT|PATIENT"
        TEXT actor_id "VARCHAR(255)"
        INTEGER from_status "0-5"
        INTEGER to_status "0-5"
        TEXT reason "TEXT"
        TEXT reason_hash "CHAR(66) 0x+HEX64"
        TEXT created_at "ISO-8601 UTC"
    }

    BLOCKCHAIN_TRANSACTIONS {
        TEXT id PK "UUIDv4"
        TEXT claim_id FK "UUIDv4, NULLABLE"
        TEXT tx_hash "CHAR(66) 0x+HEX64"
        TEXT status "PENDING|CONFIRMED|FAILED"
        TEXT method "VARCHAR(100)"
        INTEGER block_number "INTEGER"
        TEXT error_message "TEXT"
        TEXT created_at "ISO-8601 UTC"
    }

    PATIENT_VERIFICATION_TOKENS {
        TEXT id PK "UUIDv4"
        TEXT claim_id FK "UUIDv4"
        TEXT token_hash UK "CHAR(64) SHA-256"
        TEXT expires_at "ISO-8601 UTC"
        INTEGER used "BOOLEAN, DEFAULT 0"
        TEXT created_at "ISO-8601 UTC"
    }

    PATIENT_COMPLAINTS {
        TEXT id PK "UUIDv4"
        TEXT claim_id FK "UUIDv4"
        TEXT complaint_type "GHOST_PATIENT|OVERBILLING|UNPERFORMED_PROCEDURE|OTHER"
        TEXT details "TEXT"
        TEXT status "OPEN|REVIEWED|RESOLVED"
        TEXT created_at "ISO-8601 UTC"
    }
```

---

## Detailed Table Specifications

### 1. `users`
System accounts for Hospital billing staff, Certified Auditors, and Provincial Administrators.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | User UUIDv4 |
| `email` | `TEXT` | No | None | UNIQUE, INDEX `idx_users_email` | Institutional email |
| `password_hash` | `TEXT` | No | None | None | Bcrypt salted hash |
| `role` | `TEXT` | No | None | CHECK (`role IN ('ADMIN', 'HOSPITAL', 'AUDITOR')`) | System role |
| `hospital_id` | `TEXT` | Yes | `NULL` | FK `hospitals(id)` ON DELETE SET NULL | Hospital association |
| `is_active` | `INTEGER` | No | `1` | CHECK (`is_active IN (0, 1)`) | Account state |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Registration timestamp |

---

### 2. `hospitals`
Empanelled Khyber Pakhtunkhwa healthcare facilities authorized to submit Sehat Card claims.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | Hospital UUIDv4 |
| `name` | `TEXT` | No | None | None | Facility official title |
| `wallet_address`| `TEXT` | No | None | UNIQUE, INDEX `idx_hospitals_wallet` | Avalanche C-Chain signing wallet (42 hex) |
| `registration_status`| `TEXT`| No | `'ACTIVE'` | CHECK (`registration_status IN ('ACTIVE', 'SUSPENDED')`) | On-chain enrollment status |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Enrollment timestamp |

---

### 3. `packages`
KP Sehat Card surgical and medical bundles with illustrative ceiling rates.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `code` | `INTEGER`| No | None | PRIMARY KEY, CHECK (`code BETWEEN 101 AND 115`) | Package code (101–115) |
| `name` | `TEXT` | No | None | None | Procedure package title |
| `icd_code` | `TEXT` | No | None | INDEX `idx_packages_icd` | Standard ICD-10 identifier |
| `rate_pkr` | `INTEGER`| No | None | CHECK (`rate_pkr > 0`) | Maximum allowable rate (PKR) |
| `description` | `TEXT` | Yes | `NULL` | None | Clinical package bundle notes |

---

### 4. `patients`
Pseudonymous citizen registry. Strictly zero PII stored.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | Pseudonymous record UUID |
| `patient_ref` | `TEXT` | No | None | UNIQUE, INDEX `idx_patients_patient_ref` | `HMAC-SHA256(secret, cnic_digits)` |
| `family_ref` | `TEXT` | No | None | INDEX `idx_patients_family_ref` | `HMAC-SHA256(secret, head_cnic)` |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Creation timestamp |

---

### 5. `claims`
The core transactional claim record.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `claim_id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | Claim UUIDv4 |
| `claim_ref` | `TEXT` | No | None | UNIQUE, INDEX `idx_claims_ref` | Human ref (e.g. `SC-2026-000101`) |
| `hospital_id` | `TEXT` | No | None | FK `hospitals(id)`, INDEX `idx_claims_hospital` | Submitting hospital |
| `patient_ref` | `TEXT` | No | None | INDEX `idx_claims_patient_ref` | Pseudonymized patient hash |
| `family_ref` | `TEXT` | No | None | INDEX `idx_claims_family_ref` | Pseudonymized family hash |
| `package_code` | `INTEGER`| No | None | FK `packages(code)` | Billed package code |
| `diagnosis_code`| `TEXT` | No | None | INDEX `idx_claims_diagnosis` | ICD-10 diagnosis code |
| `procedure_details`| `TEXT`| Yes| `NULL` | None | Off-chain surgical/clinical notes |
| `admit_date` | `TEXT` | No | None | None | ISO UTC `YYYY-MM-DD` |
| `discharge_date`| `TEXT`| No | None | None | ISO UTC `YYYY-MM-DD` |
| `claim_amount_pkr`| `INTEGER`| No| None | CHECK (`claim_amount_pkr > 0`) | Claimed reimbursement (PKR) |
| `document_hash`| `TEXT` | No | None | None | SHA-256 of discharge document |
| `status` | `INTEGER`| No | `1` | CHECK (`status BETWEEN 0 AND 5`), INDEX `idx_claims_status` | Status code (0=NONE, 1=SUBMITTED, 2=UNDER_REVIEW, 3=APPROVED, 4=REJECTED, 5=ESCALATED) |
| `risk_score` | `INTEGER`| No | `0` | CHECK (`risk_score BETWEEN 0 AND 100`) | AI fraud score (0–100) |
| `risk_level` | `TEXT` | No | `'LOW'` | CHECK (`risk_level IN ('LOW','MEDIUM','HIGH','CRITICAL')`) | Severity bucket |
| `fingerprint` | `TEXT` | No | None | INDEX `idx_claims_fingerprint` | Canonical bytes32 SHA-256 |
| `patient_confirmed`| `INTEGER`| Yes| `NULL` | CHECK (`patient_confirmed IN (0, 1, NULL)`) | Citizen response |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | INDEX `idx_claims_created` | Submission timestamp |
| `updated_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Last update timestamp |

---

### 6. `claim_ai_analyses`
Versioned historical audit records for AI risk scoring. Records are **never overwritten**.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | Analysis UUIDv4 |
| `claim_id` | `TEXT` | No | None | FK `claims(claim_id)`, INDEX `idx_analyses_claim` | Target claim |
| `version` | `INTEGER`| No | `1` | None | Monotonically incrementing version |
| `risk_score` | `INTEGER`| No | None | CHECK (`risk_score BETWEEN 0 AND 100`) | Scored risk (0–100) |
| `risk_level` | `TEXT` | No | None | CHECK (`risk_level IN ('LOW','MEDIUM','HIGH','CRITICAL')`) | Risk classification |
| `flags` | `TEXT` | Yes | `NULL` | None | JSON array of triggered findings |
| `breakdown` | `TEXT` | Yes | `NULL` | None | JSON object of factor sub-scores |
| `patient_summary`| `TEXT` | Yes | `NULL` | None | Groq bilingual citizen text |
| `auditor_summary`| `TEXT` | Yes | `NULL` | None | Groq forensic breakdown text |
| `analysis_hash`| `TEXT` | No | None | None | SHA-256 of canonical JSON analysis |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Analysis timestamp |

---

### 7. `claim_audit_logs`
Append-only immutable audit trail capturing every lifecycle state transition.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | Log UUIDv4 |
| `claim_id` | `TEXT` | No | None | FK `claims(claim_id)`, INDEX `idx_audit_claim` | Target claim |
| `action` | `TEXT` | No | None | None | Action identifier (e.g. `RECORD_DECISION`) |
| `actor_role` | `TEXT` | No | None | None | Role executing state change |
| `actor_id` | `TEXT` | Yes | `NULL` | None | User email or agent identifier |
| `from_status` | `INTEGER`| No | None | CHECK (`from_status BETWEEN 0 AND 5`) | Prior status code |
| `to_status` | `INTEGER`| No | None | CHECK (`to_status BETWEEN 0 AND 5`) | New status code |
| `reason` | `TEXT` | Yes | `NULL` | None | Auditor note or dispute justification |
| `reason_hash` | `TEXT` | Yes | `NULL` | None | SHA-256 committed on-chain |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Log timestamp |

---

### 8. `blockchain_transactions`
Honest ledger tracking on-chain transactions across their lifecycle (`PENDING` -> `CONFIRMED` / `FAILED`).

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | Transaction record UUIDv4 |
| `claim_id` | `TEXT` | Yes | `NULL` | FK `claims(claim_id)`, INDEX `idx_tx_claim` | Associated claim (if applicable) |
| `tx_hash` | `TEXT` | Yes | `NULL` | INDEX `idx_tx_hash` | 0x Avalanche tx hash (when broadcast) |
| `status` | `TEXT` | No | `'PENDING'` | CHECK (`status IN ('PENDING', 'CONFIRMED', 'FAILED')`) | Lifecycle status |
| `method` | `TEXT` | No | None | None | Smart contract function name |
| `block_number` | `INTEGER`| Yes | `NULL` | None | Avalanche block height |
| `error_message`| `TEXT` | Yes | `NULL` | None | EVM revert string or connection error |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Broadcast timestamp |

---

### 9. `patient_verification_tokens`
Short-lived pseudonymous session tokens issued after citizen CNIC lookup.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | Token record UUIDv4 |
| `claim_id` | `TEXT` | No | None | FK `claims(claim_id)` | Bound claim |
| `token_hash` | `TEXT` | No | None | UNIQUE, INDEX `idx_tokens_hash` | SHA-256 of raw secret token |
| `expires_at` | `TEXT` | No | None | None | ISO UTC expiration time |
| `used` | `INTEGER`| No | `0` | CHECK (`used IN (0, 1)`) | Single-use guard |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Issuance timestamp |

---

### 10. `patient_complaints`
Citizen irregularity reporting.

| Column | Type | Nullable | Default | Constraints & Indexes | Description |
|---|---|---|---|---|---|
| `id` | `TEXT` | No | `(lower(hex(randomblob(16))))` | PRIMARY KEY | Complaint UUIDv4 |
| `claim_id` | `TEXT` | No | None | FK `claims(claim_id)`, INDEX `idx_complaints_claim` | Bound claim |
| `complaint_type`| `TEXT` | No | None | CHECK (`complaint_type IN ('GHOST_PATIENT', 'OVERBILLING', 'UNPERFORMED_PROCEDURE', 'OTHER')`) | Irregularity type |
| `details` | `TEXT` | No | None | None | Citizen grievance details |
| `status` | `TEXT` | No | `'OPEN'` | CHECK (`status IN ('OPEN', 'REVIEWED', 'RESOLVED')`) | Complaint lifecycle |
| `created_at` | `TEXT` | No | `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` | None | Submission timestamp |
