# SehatChain AI — Frontend API Integration Matrix

Every API endpoint defined in the binding project context is mapped below with its calling screen, user trigger, payload contract, extracted response attributes, visual loading state, and client-side error handling rules.

---

## Endpoint Integration Matrix

| Screen | User Action | Endpoint | Request Payload / Params | Response Fields Used | Loading UI | Error Codes Handled |
|---|---|---|---|---|---|---|
| `/login` | Click "Sign In" | `POST /api/auth/login` | Body: `{ email, password }` | `data.access_token`, `data.role`, `data.hospital_id`, `data.email` | Button spinner with text *"Authenticating..."* | `401 INVALID_CREDENTIALS`<br>`403 ACCOUNT_DISABLED`<br>`500 INTERNAL_ERROR` |
| Global Shell (on reload) | App mounts / checks session | `GET /api/auth/me` | Headers: `Authorization: Bearer <token>` | `data.id`, `data.email`, `data.role`, `data.hospital_id`, `data.is_active` | Topbar profile placeholder shimmer | `401 UNAUTHORIZED` (auto-logout)<br>`404 USER_NOT_FOUND` |
| `/admin/hospitals` | Page loads / tab switches | `GET /api/hospitals` | Query: `?page=1&size=50` | `data[].id`, `data[].name`, `data[].wallet_address`, `data[].registration_status`, `data[].created_at`, `meta` | Table skeleton rows (4 rows) | `500 INTERNAL_ERROR`<br>`Network Error` (renders retryable `ErrorState`) |
| `/admin/hospitals` | Submit "Enroll Hospital" form | `POST /api/hospitals` | Body: `{ name, wallet_address }` | `data.id`, `data.name`, `data.wallet_address`, `data.registration_status` | Modal button spinner *"Registering on Avalanche..."* | `400 HOSPITAL_EXISTS`<br>`403 FORBIDDEN` (non-admin)<br>`422 VALIDATION_ERROR` |
| `/hospital/claims/new`, `/admin` | Form load / Package filter load | `GET /api/packages` | None | `data[].code`, `data[].name`, `data[].icd_code`, `data[].rate_pkr`, `data[].description` | Select dropdown skeleton shimmer | `500 INTERNAL_ERROR` (disables form submission) |
| `/hospital/claims/new` | Click "Register Claim on Avalanche" | `POST /api/claims` | Body: `{ cnic_digits, family_digits, package_code, diagnosis_code, procedure_details, admit_date, discharge_date, claim_amount_pkr, document_hash }` | `data.claim_id`, `data.claim_ref`, `data.status`, `data.fingerprint`, `data.claim_amount_pkr` | Full button progress bar: *"Hashing -> Signing -> Registering"* | `400 AMOUNT_EXCEEDS_PACKAGE_RATE`<br>`400 NO_HOSPITAL_ATTACHED`<br>`400 INVALID_PACKAGE`<br>`403 FORBIDDEN` |
| `/hospital/claims`, `/auditor` | Page load / filter select / paginate | `GET /api/claims` | Query: `?page=1&size=20&status=X&risk_level=Y&hospital_id=Z` | `data[].claim_id`, `data[].claim_ref`, `data[].package_code`, `data[].diagnosis_code`, `data[].claim_amount_pkr`, `data[].status`, `data[].risk_score`, `data[].risk_level`, `data[].admit_date`, `data[].discharge_date`, `meta` | Table row shimmer skeletons | `401 UNAUTHORIZED`<br>`403 FORBIDDEN`<br>`Network Error` |
| `/claims/[id]`, `/auditor/claims/[id]` | Navigate to claim detail | `GET /api/claims/{id}` | Path: `{id}` (UUID or `claim_ref`) | `data.claim_id`, `data.claim_ref`, `data.hospital_id`, `data.patient_ref`, `data.family_ref`, `data.package_code`, `data.diagnosis_code`, `data.procedure_details`, `data.admit_date`, `data.discharge_date`, `data.claim_amount_pkr`, `data.document_hash`, `data.status`, `data.risk_score`, `data.risk_level`, `data.fingerprint`, `data.patient_confirmed`, `data.created_at` | Full-page investigation card skeleton | `404 CLAIM_NOT_FOUND` (renders friendly 404 with queue link) |
| `/auditor/claims/[id]` | Click "Re-evaluate AI Risk" | `POST /api/claims/{id}/analyze` | Path: `{id}` | `data.claim_id`, `data.version`, `data.risk_score`, `data.risk_level`, `data.flags`, `data.breakdown`, `data.patient_summary`, `data.auditor_summary`, `data.analysis_hash` | Circular pulsing radar animation on `RiskGauge` | `404 CLAIM_NOT_FOUND`<br>`400 PACKAGE_NOT_FOUND`<br>`500 AI_ENGINE_ERROR` |
| `/claims/[id]`, `/auditor/claims/[id]` | Detail page loads AI analysis | `GET /api/claims/{id}/analysis` | Path: `{id}` | `data.version`, `data.risk_score`, `data.risk_level`, `data.flags`, `data.breakdown`, `data.patient_summary`, `data.auditor_summary`, `data.analysis_hash` | Findings panel shimmer placeholder | `404 ANALYSIS_NOT_FOUND` (prompts: *"Click Evaluate to generate first forensic analysis"*) |
| `/auditor/claims/[id]` | Click "Approve" / "Reject" / "Escalate" | `POST /api/claims/{id}/decisions` | Path: `{id}`, Body: `{ decision: 3\|4\|5, reason_text: string }` | `data.claim_id`, `data.decision`, `data.reason_hash`, `data.tx_hash`, `data.blockchain_status` | Modal button spinner *"Broadcasting Decision to Avalanche..."* | `400 INVALID_DECISION`<br>`400 INVALID_STATUS_TRANSITION`<br>`403 FORBIDDEN` (non-auditor)<br>`404 CLAIM_NOT_FOUND` |
| `/claims/[id]`, `/verify` | Click "Verify On-Chain" / Run Audit | `POST /api/claims/{id}/verify` | Path: `{id}`, Body (optional): `{ fingerprint?: string }` | `data.claim_id`, `data.on_chain`, `data.status`, `data.fingerprint_match`, `data.stored_fingerprint`, `data.computed_fingerprint` | Rotating shield verification spinner | `404 CLAIM_NOT_FOUND`<br>`500 RPC_CONNECTION_FAILED` |
| `/claims/[id]`, `/verify` | Page loads transaction history | `GET /api/claims/{id}/blockchain` | Path: `{id}` | `data.transactions[].id`, `data.transactions[].tx_hash`, `data.transactions[].status`, `data.transactions[].method`, `data.transactions[].block_number`, `data.transactions[].created_at`, `data.on_chain_status`, `data.on_chain_risk_score`, `data.on_chain_fingerprint` | `TxCard` and `TxTimeline` shimmer blocks | `404 CLAIM_NOT_FOUND`<br>`500 CHAIN_READ_ERROR` |
| `/patient` | Citizen enters CNIC & searches | `POST /api/patient/verify` | Body: `{ cnic_digits: string }` | `data[].claim_id`, `data[].claim_ref`, `data[].package_name`, `data[].admit_date`, `data[].discharge_date`, `data[].claim_amount_pkr`, `data[].status`, `data[].patient_confirmed`, `data[].plain_summary` | Card stack skeleton (2 cards) | `422 INVALID_CNIC_FORMAT`<br>`500 INTERNAL_ERROR` |
| `/patient` | Citizen clicks "Confirm" or "Dispute" | `POST /api/patient/respond` | Body: `{ claim_id: string, confirmed: boolean }` | `data.claim_id`, `data.confirmed`, `data.status`, `data.blockchain_status`, `data.tx_hash` | Card action button turns into inline spinner | `404 CLAIM_NOT_FOUND`<br>`400 RESPONSE_ALREADY_RECORDED`<br>`500 RELAYER_FAILED` |
| `/patient` | Citizen submits irregularity report | `POST /api/patient/complaints` | Body: `{ claim_id: string, complaint_type: string, details: string }` | `data.complaint_id`, `data.claim_id`, `data.status`, `data.message` | Modal submit button spinner | `404 CLAIM_NOT_FOUND`<br>`422 VALIDATION_ERROR` |
| `/admin`, `/` | Live dashboard polling | `GET /api/dashboard/summary` | None | `data.total_claims`, `data.submitted_claims`, `data.under_review_claims`, `data.escalated_claims`, `data.approved_claims`, `data.rejected_claims`, `data.total_amount_pkr`, `data.approved_amount_pkr`, `data.critical_risk_count`, `data.high_risk_count`, `data.medium_risk_count`, `data.low_risk_count`, `data.recent_transactions` | `StatCard` and Chart skeletons on initial load | `500 INTERNAL_ERROR`<br>`Network Error` |
| Topbar, `/admin` | Ambient status polling (every 30s) | `GET /api/health` | None | `data.status`, `data.database`, `data.blockchain_rpc`, `data.timestamp` | Small badge pulsing dot | `Network Error` (switches badge to Amber/Red) |

---

## Complete Endpoint Coverage Verification

All 16 API endpoints specified in the shared project context are active and integrated above:
1. `POST /auth/login` — Mapped (`/login`)
2. `GET /auth/me` — Mapped (`Global Shell`)
3. `GET /hospitals` — Mapped (`/admin/hospitals`)
4. `POST /hospitals` — Mapped (`/admin/hospitals`)
5. `GET /packages` — Mapped (`/hospital/claims/new`, `/admin`)
6. `POST /claims` — Mapped (`/hospital/claims/new`)
7. `GET /claims` — Mapped (`/hospital/claims`, `/auditor`)
8. `GET /claims/{id}` — Mapped (`/claims/[id]`, `/auditor/claims/[id]`)
9. `POST /claims/{id}/analyze` — Mapped (`/auditor/claims/[id]`)
10. `GET /claims/{id}/analysis` — Mapped (`/claims/[id]`, `/auditor/claims/[id]`)
11. `POST /claims/{id}/decisions` — Mapped (`/auditor/claims/[id]`)
12. `POST /claims/{id}/verify` — Mapped (`/claims/[id]`, `/verify`)
13. `GET /claims/{id}/blockchain` — Mapped (`/claims/[id]`, `/verify`)
14. `POST /patient/verify` — Mapped (`/patient`)
15. `POST /patient/respond` — Mapped (`/patient`)
16. `POST /patient/complaints` — Mapped (`/patient`)
17. `GET /dashboard/summary` — Mapped (`/admin`, `/`)
18. `GET /health` — Mapped (`Topbar`, `/admin`)
