# SehatChain AI — LangGraph Forensic Workflow Pipeline

This document specifies the LangGraph StateGraph pipeline, typed execution state, node contracts, error-handling invariants, and the dual-engine execution switch (`WORKFLOW_ENGINE`).

---

## 1. Typed State Schema (`ClaimAnalysisState`)

```python
from typing import TypedDict, List, Dict, Any, Optional

class FindingDict(TypedDict):
    code: str
    title: str
    category: str  # hospital | duplicate | billing | clinical | pattern
    weight: int
    severity: str  # LOW | MEDIUM | HIGH | CRITICAL
    evidence: Dict[str, Any]

class ClaimAnalysisState(TypedDict):
    # Input identifiers
    claim_id: str
    request_id: str

    # Loaded database entities
    claim: Optional[Dict[str, Any]]
    package: Optional[Dict[str, Any]]
    hospital: Optional[Dict[str, Any]]
    historical_claims: List[Dict[str, Any]]

    # Evaluation artifacts
    is_valid: bool
    flags: List[FindingDict]
    category_scores: Dict[str, int]
    risk_score: int
    risk_level: str  # LOW | MEDIUM | HIGH | CRITICAL

    # Summaries
    patient_summary: Optional[str]
    auditor_summary: Optional[str]

    # Cryptographic & Blockchain State
    analysis_hash: Optional[str]
    tx_hash: Optional[str]
    blockchain_status: str  # PENDING | CONFIRMED | FAILED

    # Pipeline Diagnostics & Fault Tolerance
    errors: List[str]
    retry_count: int
    workflow_completed: bool
```

---

## 2. StateGraph Pipeline Architecture

The workflow operates as an 11-stage directed acyclic graph. Every node receives the immutable state, performs deterministic evaluation or I/O, and returns incremental state updates:

```mermaid
flowchart TD
    START([Workflow Start]) --> N1[1. load_claim_data]
    N1 --> N2[2. validate_schema_and_fingerprint]
    N2 --> N3[3. check_duplicate_admissions]
    N3 --> N4[4. check_billing_anomalies]
    N4 --> N5[5. check_clinical_consistency]
    N5 --> N6[6. check_hospital_status]
    N6 --> N7[7. check_volume_and_ml_patterns]
    N7 --> N8[8. aggregate_risk_score]
    N8 --> N9[9. generate_groq_explainer]
    N9 --> N10[10. persist_versioned_analysis]
    N10 --> N11[11. record_on_chain]
    N11 --> END_STATE([Workflow Complete])

    subgraph Failure Handler
        N1 -. Exception .-> ERR[Flag: ANALYSIS_INCOMPLETE]
        N2 -. Exception .-> ERR
        N3 -. Exception .-> ERR
        N4 -. Exception .-> ERR
        N5 -. Exception .-> ERR
        N6 -. Exception .-> ERR
        N7 -. Exception .-> ERR
        N8 -. Exception .-> ERR
        N9 -. Exception .-> ERR
        N10 -. Exception .-> ERR
        N11 -. Exception .-> ERR
        ERR --> N10
    end
```

---

## 3. Node Specifications & Contracts

### Node 1: `load_claim_data`
- **Input:** `claim_id`
- **Output:** Populates `claim`, `package`, `hospital`, and `historical_claims` (patient claims in past 365 days, hospital claims in past 90 days).
- **Failure Behavior:** If claim does not exist, sets `workflow_completed = False` and routes directly to END.

### Node 2: `validate_schema_and_fingerprint`
- **Input:** Loaded claim fields.
- **Output:** Verifies the stored canonical `fingerprint` against a newly recomputed fingerprint of the database record.
- **Contract:** If recomputed hash diverges, injects finding `TAMPER_SUSPECTED` (Weight 50, Severity `CRITICAL`).

### Node 3: `check_duplicate_admissions`
- **Category:** `duplicate`
- **Checks:**
  1. `OVERLAPPING_ADMISSION`: Queries inpatient date overlaps for the same `patient_ref` across other facilities.
  2. `EXACT_DUPLICATE_CLAIM`: Queries identical `package_code` and `admit_date` for the same `patient_ref`.
- **Output:** Appends findings to `flags`.

### Node 4: `check_billing_anomalies`
- **Category:** `billing`
- **Checks:**
  1. `FAMILY_ANNUAL_LIMIT_EXCEEDED`: Computes annual cumulative spend for `family_ref`. Flags if $> \text{PKR } 1,000,000$.
  2. `DISPROPORTIONATE_SHORT_STAY`: Flags surgical claims where amount $> 90\%$ rate cap and stay $\le 1$ day.
- **Output:** Appends findings to `flags`.

### Node 5: `check_clinical_consistency`
- **Category:** `clinical`
- **Checks:**
  1. `ICD10_PACKAGE_MISMATCH`: Matches `diagnosis_code` against authorized package ICD-10 map.
  2. `STAY_DURATION_ANOMALY`: Checks if `duration_days` is $> 2\times$ or $< 0.3\times$ package standard.
- **Output:** Appends findings to `flags`.

### Node 6: `check_hospital_status`
- **Category:** `hospital`
- **Checks:**
  1. `HOSPITAL_UNREGISTERED`: Checks `hospital.registration_status == 'ACTIVE'` and wallet match on-chain.
- **Output:** Appends findings to `flags`.

### Node 7: `check_volume_and_ml_patterns`
- **Category:** `pattern`
- **Checks:**
  1. `HOSPITAL_VOLUME_SPIKE`: Compares 7-day volume for this package vs. 30-day median.
  2. `ML_PATTERN_ANOMALY`: Runs vectorized provider features through XGBoost model.
- **Output:** Appends findings to `flags`.

### Node 8: `aggregate_risk_score`
- **Input:** Complete `flags` list.
- **Logic:**
  ```python
  categories = {"hospital": 0, "duplicate": 0, "billing": 0, "clinical": 0, "pattern": 0}
  for f in state["flags"]:
      categories[f["category"]] = max(categories[f["category"]], f["weight"])
  raw_score = sum(categories.values())
  risk_score = min(100, max(0, raw_score))
  ```
- **Output:** `risk_score` (0–100), `risk_level` (`LOW` | `MEDIUM` | `HIGH` | `CRITICAL`).

### Node 9: `generate_groq_explainer`
- **Input:** `flags`, `package.name`, `claim.claim_amount_pkr`, `risk_score`, `risk_level`.
- **Output:** `patient_summary`, `auditor_summary`.
- **Timeout & Retry:** Max 2 retries with 1500ms timeout. On failure, triggers `template_fallback()`.

### Node 10: `persist_versioned_analysis`
- **Input:** Complete forensic evaluation.
- **Logic:**
  1. Computes `analysis_hash = SHA-256(canonical_json(stored_analysis))`.
  2. Queries current max version for `claim_id` and inserts version `V + 1`.
  3. Updates claim `status = 5 (ESCALATED)` if `risk_score >= 80`, else `status = 2 (UNDER_REVIEW)`.
- **Output:** `analysis_hash`.

### Node 11: `record_on_chain`
- **Input:** `claim_id`, `risk_score`, `analysis_hash`.
- **Logic:** Calls `recordAnalysis(claimId, riskScore, analysisHash)` signed by `AGENT_ROLE` private key.
- **Output:** `tx_hash`, `blockchain_status: "CONFIRMED"`.

---

## 4. Failure Handling Invariant

> **Rule:** A failed pipeline node must **NEVER silently pass**.

If any node encounters an unexpected exception (e.g. database disconnect, malformed date string, network drop):
1. The error is captured in `state["errors"]`.
2. A formal finding is injected into `flags`:
   ```json
   {
     "code": "ANALYSIS_INCOMPLETE",
     "title": "Forensic Analysis Degraded",
     "category": "clinical",
     "weight": 25,
     "severity": "HIGH",
     "evidence": { "failed_node": "check_clinical_consistency", "error": "Database lock" }
   }
   ```
3. The pipeline continues execution through `aggregate_risk_score` and `persist_versioned_analysis` so the auditor is visibly alerted that forensic evaluation was degraded.

---

## 5. Dual Workflow Engine Switch (`WORKFLOW_ENGINE`)

To guarantee zero operational dependencies during testing or low-memory environments, the backend supports dual execution modes toggled via environment variable:

```env
WORKFLOW_ENGINE=langgraph   # Options: 'langgraph' | 'simple'
```

### 1. `langgraph` Engine
Uses `langgraph.graph.StateGraph` with explicit checkpointing, graph visualization, and conditional node branching.

### 2. `simple` Engine (Deterministic Procedural Fallback)
Executes the exact same node functions sequentially inside a plain Python synchronous loop:
```python
def run_simple_workflow(claim_id: str, db: Session) -> ClaimAnalysisState:
    state: ClaimAnalysisState = init_state(claim_id)
    nodes = [
        load_claim_data,
        validate_schema_and_fingerprint,
        check_duplicate_admissions,
        check_billing_anomalies,
        check_clinical_consistency,
        check_hospital_status,
        check_volume_and_ml_patterns,
        aggregate_risk_score,
        generate_groq_explainer,
        persist_versioned_analysis,
        record_on_chain,
    ]
    for node_fn in nodes:
        try:
            updates = node_fn(state, db)
            state.update(updates)
        except Exception as e:
            state["errors"].append(f"{node_fn.__name__}: {str(e)}")
            state["flags"].append(create_incomplete_flag(node_fn.__name__, str(e)))
    return state
```
Both engines output identical schema, identical canonical JSON, and identical SHA-256 analysis hashes.
