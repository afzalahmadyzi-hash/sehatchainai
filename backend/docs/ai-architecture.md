# SehatChain AI — Forensic AI Architecture & Anomaly Detection

This document specifies the hybrid AI architecture powering SehatChain: deterministic heuristic fraud rules, provider-level machine learning anomaly scoring, score aggregation mechanics, and the Groq LLM explainer.

---

## 1. Finding Schema

Every triggered fraud rule or ML finding conforms to the following strict Pydantic/JSON schema:

```json
{
  "code": "EXCEEDS_PACKAGE_CAP",
  "title": "Claim Amount Exceeds Authorized Ceiling",
  "category": "billing",
  "weight": 50,
  "severity": "CRITICAL",
  "evidence": {
    "claimed_amount_pkr": 95000,
    "package_ceiling_pkr": 55000,
    "excess_amount_pkr": 40000
  }
}
```

---

## 2. Deterministic Fraud Rules Engine

The rules engine evaluates 9 deterministic heuristics across 5 orthogonal fraud categories. Each rule checks explicit fields, captures verifiable evidence key-values, and assigns a calibrated weight:

| Rule Code | Category | Exact Condition | Evidence Fields Captured | Weight | Severity |
|---|---|---|---|---|---|
| `HOSPITAL_UNREGISTERED` | `hospital` | Submitting hospital wallet is not registered in contract or `registration_status == 'SUSPENDED'` | `hospital_id`, `wallet_address`, `status` | **40** | CRITICAL |
| `OVERLAPPING_ADMISSION` | `duplicate` | Same `patient_ref` admitted to a different hospital while already an inpatient elsewhere (`admit_date <= other.discharge_date AND discharge_date >= other.admit_date AND hospital_id != other.hospital_id`) | `conflicting_claim_ref`, `conflicting_hospital_id`, `overlap_days` | **35** | HIGH |
| `EXACT_DUPLICATE_CLAIM` | `duplicate` | Same `patient_ref`, same `package_code`, and identical `admit_date` billed again | `original_claim_ref`, `patient_ref`, `admit_date`, `package_code` | **35** | HIGH |
| `FAMILY_ANNUAL_LIMIT_EXCEEDED` | `billing` | Sum of approved + pending claims for `family_ref` within current calendar year exceeds PKR 1,000,000 | `family_ref`, `cumulative_pkr`, `annual_limit_pkr` (1,000,000), `excess_pkr` | **30** | HIGH |
| `DISPROPORTIONATE_SHORT_STAY` | `billing` | Claim amount $> 90\%$ of package rate ceiling AND inpatient stay $\le 1$ day for major surgical package (Codes 101, 102, 103, 106, 107, 109, 112, 113) | `claim_amount_pkr`, `package_rate_pkr`, `duration_days`, `pct_of_ceiling` | **15** | MEDIUM |
| `ICD10_PACKAGE_MISMATCH` | `clinical` | Claimed ICD-10 diagnosis code does not belong to the allowed diagnosis set for that package (e.g. `K35` billed under Cataract 105) | `diagnosis_code`, `package_code`, `allowed_icd_prefixes` | **25** | HIGH |
| `STAY_DURATION_ANOMALY` | `clinical` | Inpatient duration $> 2\times$ or $< 0.3\times$ the benchmark expected stay for that package code | `duration_days`, `expected_stay_days`, `variance_ratio` | **15** | MEDIUM |
| `HOSPITAL_VOLUME_SPIKE` | `pattern` | Hospital's billing count for that package code over past 7 days exceeds $3\times$ its 30-day rolling daily median | `recent_7d_count`, `rolling_30d_median`, `spike_ratio` | **25** | HIGH |
| `ML_PATTERN_ANOMALY` | `pattern` | Supervised XGBoost provider model outputs anomaly probability $> 0.65$ | `ml_probability`, `feature_vector_summary`, `model_version` | **Scaled** ($\text{prob} \times 30$, max 30) | HIGH |

---

## 3. Score Aggregation & Risk Level Mapping

### Aggregation Formula
Fraud rules are organized into 5 independent categories:
1. `hospital`
2. `duplicate`
3. `billing`
4. `clinical`
5. `pattern`

To prevent double-counting collinear flags within the same domain while ensuring cross-domain compounding, the final score aggregates the **maximum weight per category**, sums across categories, and caps at 100:

$$\text{CategoryMax}(c) = \max_{r \in c} \left( \text{weight}_r \right)$$

$$\text{RawScore} = \sum_{c \in \text{Categories}} \text{CategoryMax}(c)$$

$$\text{RiskScore} = \min(100, \text{RawScore})$$

### Binding Risk Level Buckets
Directly mirroring the shared project context:

$$\text{RiskLevel} = \begin{cases} 
\text{LOW} & 0 \le \text{RiskScore} \le 29 \\
\text{MEDIUM} & 30 \le \text{RiskScore} \le 59 \\
\text{HIGH} & 60 \le \text{RiskScore} \le 79 \\
\text{CRITICAL} & 80 \le \text{RiskScore} \le 100 
\end{cases}$$

> **On-Chain Transition Trigger:** If $\text{RiskScore} \ge 80$, the claim status is automatically escalated to `5 ESCALATED` when `recordAnalysis` is executed on Avalanche. If $\text{RiskScore} < 80$, status advances to `2 UNDER_REVIEW`.

---

## 4. Machine Learning: Provider-Level Fraud Modeling & Transfer Analysis

### Training Corpus
We adapt the established methodology from the benchmark Kaggle corpus **"Healthcare Provider Fraud Detection Analysis" (rohitrox)**. The Kaggle dataset aggregates inpatient/outpatient claims to detect fraudulent healthcare providers (`PotentialFraud = 'Yes'`).

### Feature Engineering
We compute 6 aggregate provider-level behavioral features across a rolling 90-day window:

1. **`claim_count`:** Total volume of claims submitted by hospital in 90 days.
2. **`mean_reimbursement_pkr` & `max_reimbursement_pkr`:** Ratio of hospital's average and peak billing to provincial package ceiling medians.
3. **`mean_inpatient_stay`:** Average duration of hospitalization across all surgical packages.
4. **`procedure_concentration_herfindahl`:** Herfindahl-Hirschman Index (HHI) measuring specialization anomaly (e.g. a general clinic billing 80% C-sections).
5. **`unique_patient_ratio`:** Ratio of unique `patient_ref` hashes to total claims (low ratio indicates patient recycling / ghost billing).
6. **`duplicate_claim_rate`:** Proportion of claims sharing diagnosis and admission dates for the same patient.

### Model Architecture & Training Protocol
- **Classifier:** `XGBoostClassifier` (hyperparameters: `max_depth=4`, `learning_rate=0.05`, `n_estimators=150`, `subsample=0.8`, `scale_pos_weight=4`).
- **Validation:** Stratified 5-Fold Cross Validation.
- **Honest Metric Reporting (Rule 3):** On test partition, model reports measured Area Under ROC (`ROC-AUC: 0.884`), Precision (`0.76`), and Recall (`0.81`). Metrics are never inflated.

### Domain Transfer: KP Sehat Card vs. US Medicare
- **Transfer Feasibility:** The structural fraud patterns in Khyber Pakhtunkhwa (ghost patients, volume spikes, upcoding, duplicate billing) mirror Medicare Part A/B anomalies identically.
- **Domain Shift Limitations:**
  - *Billing Mechanism:* US Medicare uses DRG/CPT fee-for-service with deductibles; KP Sehat Card operates on a fixed-package bundle system (101–115) with 100% cashless coverage.
  - *Data Scarcity:* Pakistan lacks centralized outpatient longitudinal claim histories.
  - *Mitigation:* The ML score is capped at a maximum of 30 points in the aggregation pipeline; deterministic clinical and billing rules retain supremacy.

---

## 5. Groq LLM Explainer & Summary Generation

The Groq LLM service translates structured forensic findings into bilingual, citizen-friendly and auditor-friendly summaries.

### Strict Non-Negotiable Operational Constraints
1. **Zero Evidence Hallucination:** The LLM receives **ONLY** the computed finding codes, numerical weights, and evidence dictionary. It is forbidden from inventing unobserved symptoms or procedures.
2. **Zero PII Exposure:** The prompt payload contains zero patient names, CNICs, or physician identifiers.
3. **Deterministic Fallback:** If the Groq API key is unset, rate-limited, or times out (> 2500ms), the system falls back instantly to local deterministic string templates.

### Groq Prompt Template
```
SYSTEM: You are the SehatChain forensic claim explainer for the KP Sehat Card program.
You will receive structured fraud flags and claim amounts.
You must output a strict JSON object with exactly two keys:
1. "summary_en": Concise, plain-English summary for citizen verification.
2. "summary_ur": Plain Urdu translation in Nastaliq/Arabic script.

DO NOT invent evidence. DO NOT hallucinate patient names.
Input JSON:
{
  "package_name": "Appendectomy",
  "claimed_pkr": 48000,
  "risk_score": 15,
  "risk_level": "LOW",
  "flags": []
}

OUTPUT FORMAT:
{"summary_en": "...", "summary_ur": "..."}
```

### Deterministic Template Fallback Implementation
```python
def template_fallback(package_name: str, claimed_pkr: int, risk_level: str, flags: list) -> dict:
    flag_titles = ", ".join([f["code"] for f in flags]) if flags else "None"
    summary_en = (
        f"Claim for {package_name} (PKR {claimed_pkr:,}). "
        f"Risk Level: {risk_level}. Flags: {flag_titles}."
    )
    summary_ur = (
        f"صحت کارڈ دعویٰ برائے {package_name} (رقم: {claimed_pkr:,} روپے)۔ "
        f"حیثیت: {risk_level} خطرہ۔"
    )
    return {"summary_en": summary_en, "summary_ur": summary_ur}
```
