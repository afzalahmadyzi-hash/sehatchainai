/**
 * SehatChain AI — Shared Binding Contract & Type Definitions
 * Strict TypeScript types reflecting smart contract and backend specifications.
 * NO PII (names, CNIC, phone, diagnosis text, documents) is permitted on-chain.
 */

// ==========================================
// 1. Roles & Status Enums
// ==========================================

export type Role = "ADMIN" | "HOSPITAL" | "AUDITOR" | "PATIENT";

export enum ClaimStatusCode {
  NONE = 0,
  SUBMITTED = 1,
  UNDER_REVIEW = 2,
  APPROVED = 3,
  REJECTED = 4,
  ESCALATED = 5,
}

export type ClaimStatus =
  | ClaimStatusCode.NONE
  | ClaimStatusCode.SUBMITTED
  | ClaimStatusCode.UNDER_REVIEW
  | ClaimStatusCode.APPROVED
  | ClaimStatusCode.REJECTED
  | ClaimStatusCode.ESCALATED;

export const CLAIM_STATUS_LABEL: Record<ClaimStatus, string> = {
  [ClaimStatusCode.NONE]: "NONE",
  [ClaimStatusCode.SUBMITTED]: "SUBMITTED",
  [ClaimStatusCode.UNDER_REVIEW]: "UNDER_REVIEW",
  [ClaimStatusCode.APPROVED]: "APPROVED",
  [ClaimStatusCode.REJECTED]: "REJECTED",
  [ClaimStatusCode.ESCALATED]: "ESCALATED",
} as const;

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export const RISK_SCORE_RANGES = {
  LOW: { min: 0, max: 29 },
  MEDIUM: { min: 30, max: 59 },
  HIGH: { min: 60, max: 79 },
  CRITICAL: { min: 80, max: 100 },
} as const;

// ==========================================
// 2. State Transition Map (Mirrors Contract)
// ==========================================

/**
 * Valid state transitions enforced by the Solidity contract:
 * - 1 SUBMITTED -> 2 UNDER_REVIEW (AI score < 80)
 * - 1 SUBMITTED -> 5 ESCALATED (AI score >= 80)
 * - 1 SUBMITTED -> 5 ESCALATED (Patient dispute or Auditor manual escalation)
 * - 2 UNDER_REVIEW -> 5 ESCALATED (Patient dispute or Auditor manual escalation)
 * - 2 UNDER_REVIEW -> 3 APPROVED (Auditor only)
 * - 2 UNDER_REVIEW -> 4 REJECTED (Auditor only)
 * - 5 ESCALATED -> 3 APPROVED (Auditor only)
 * - 5 ESCALATED -> 4 REJECTED (Auditor only)
 * Terminal states (3 APPROVED, 4 REJECTED) allow zero outgoing transitions.
 */
export const VALID_STATUS_TRANSITIONS: Record<ClaimStatus, readonly ClaimStatus[]> = {
  [ClaimStatusCode.NONE]: [ClaimStatusCode.SUBMITTED],
  [ClaimStatusCode.SUBMITTED]: [ClaimStatusCode.UNDER_REVIEW, ClaimStatusCode.ESCALATED],
  [ClaimStatusCode.UNDER_REVIEW]: [
    ClaimStatusCode.APPROVED,
    ClaimStatusCode.REJECTED,
    ClaimStatusCode.ESCALATED,
  ],
  [ClaimStatusCode.APPROVED]: [],
  [ClaimStatusCode.REJECTED]: [],
  [ClaimStatusCode.ESCALATED]: [ClaimStatusCode.APPROVED, ClaimStatusCode.REJECTED],
} as const;

export function isValidTransition(from: ClaimStatus, to: ClaimStatus): boolean {
  return VALID_STATUS_TRANSITIONS[from].includes(to);
}

// ==========================================
// 3. API Envelope & Standard Responses
// ==========================================

export interface ApiError {
  code: string;
  message: string;
  status?: number;
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: {
    page?: number;
    size?: number;
    total?: number;
    pages?: number;
    [key: string]: unknown;
  };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
  pages: number;
}

// ==========================================
// 4. Core Domain Entities
// ==========================================

export interface Package {
  code: number; // 101 to 115
  name: string;
  icd_code: string;
  rate_pkr: number;
  description?: string;
}

export interface Hospital {
  id: string; // UUID
  name: string;
  wallet_address: string; // 0x Avalanche C-Chain address
  registration_status: "ACTIVE" | "SUSPENDED";
  created_at: string;
}

export interface Claim {
  claim_id: string; // UUIDv4
  claim_ref: string; // e.g. "SC-2026-000123"
  hospital_id: string; // UUID
  patient_ref: string; // hex64 = HMAC-SHA256(secret, cnic)
  family_ref: string; // hex64 = HMAC-SHA256(secret, head_cnic)
  package_code: number; // 101 to 115
  diagnosis_code: string; // ICD-10
  procedure_details?: string; // Off-chain only
  admit_date: string; // YYYY-MM-DD (UTC)
  discharge_date: string; // YYYY-MM-DD (UTC)
  claim_amount_pkr: number; // Whole rupees
  document_hash: string; // SHA-256 hex64
  status: ClaimStatus; // 0=NONE, 1=SUBMITTED, 2=UNDER_REVIEW, 3=APPROVED, 4=REJECTED, 5=ESCALATED
  risk_score: number; // 0 to 100
  risk_level: RiskLevel; // LOW, MEDIUM, HIGH, CRITICAL
  fingerprint: string; // bytes32 hex64 (0x-prefixed)
  patient_confirmed: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface ClaimCreateRequest {
  cnic_digits: string;
  family_digits: string;
  package_code: number;
  diagnosis_code: string;
  procedure_details?: string;
  admit_date: string;
  discharge_date: string;
  claim_amount_pkr: number;
  document_hash: string;
}

// ==========================================
// 5. AI Findings & Analysis
// ==========================================

export interface Finding {
  code: string;
  title?: string;
  severity: RiskLevel;
  weight: number;
  description: string;
  category?: string;
  evidence?: Record<string, string | number | boolean>;
}

export interface Analysis {
  claim_id: string;
  version: number;
  risk_score: number;
  risk_level: RiskLevel;
  flags: Finding[];
  breakdown: {
    base_score?: number;
    flags_triggered?: number;
    package_code?: number;
    claimed_amount?: number;
    rate_ceiling?: number;
    duration_days?: number;
    [key: string]: unknown;
  };
  patient_summary?: string;
  patient_summary_ur?: string;
  auditor_summary?: string;
  node_trace?: Array<{ node: string; status: string; duration_ms: number }>;
  analysis_hash: string; // SHA-256 canonical JSON hash (0x-prefixed)
  created_at: string;
}

// ==========================================
// 6. Blockchain State & Transactions
// ==========================================

export interface BlockchainTx {
  id: string;
  claim_id?: string;
  tx_hash?: string; // Hex transaction hash on Avalanche
  status: "PENDING" | "CONFIRMED" | "FAILED";
  method:
    | "registerHospital"
    | "setPackageRate"
    | "registerClaim"
    | "recordAnalysis"
    | "recordPatientResponse"
    | "recordDecision";
  block_number?: number;
  error_message?: string;
  created_at: string;
}

export interface OnChainClaim {
  hospital_id: string; // bytes32
  package_code: number; // uint16
  amount_pkr: number; // uint256
  fingerprint: string; // bytes32
  status: ClaimStatus; // uint8
  risk_score: number; // uint8
  analysis_hash: string; // bytes32
  reason_hash: string; // bytes32
  patient_confirmed: boolean;
  has_patient_response: boolean;
}

export interface VerifyResult {
  claim_id: string;
  on_chain: boolean;
  status: ClaimStatus;
  fingerprint_match: boolean;
  stored_fingerprint: string;
  computed_fingerprint: string;
}

// ==========================================
// 7. System Dashboard & Governance
// ==========================================

export interface DashboardSummary {
  total_claims: number;
  submitted_claims: number;
  under_review_claims: number;
  escalated_claims: number;
  approved_claims: number;
  rejected_claims: number;
  total_amount_pkr: number;
  approved_amount_pkr: number;
  pkr_under_review?: number;
  pkr_escalated?: number;
  pkr_approved?: number;
  pkr_rejected?: number;
  critical_risk_count: number;
  high_risk_count: number;
  medium_risk_count: number;
  low_risk_count: number;
  top_5_risky_hospitals?: Array<{
    hospital_id: string;
    name: string;
    claim_count: number;
    avg_risk_score: number;
    total_pkr: number;
  }>;
  daily_series?: Array<{ date: string; count: number; pkr: number }>;
  recent_transactions: BlockchainTx[];
}

export interface SystemHealth {
  status: "HEALTHY" | "DEGRADED" | "DOWN";
  database: "CONNECTED" | "DISCONNECTED";
  blockchain_rpc: "CONNECTED" | "UNAVAILABLE";
  timestamp: string;
}
