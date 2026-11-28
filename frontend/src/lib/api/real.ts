import { apiClient } from "./client";
import {
  ApiEnvelope,
  Claim,
  Package,
  Hospital,
  Analysis,
  DashboardSummary,
  VerifyResult,
  ClaimStatus,
  Paginated,
  ClaimCreateRequest,
} from "../../../types/contract";

function unwrap<T>(res: unknown): T {
  const env = res as ApiEnvelope<T>;
  return env && typeof env === "object" && "data" in env ? env.data : (res as T);
}

export const realGetDashboardSummary = async (): Promise<DashboardSummary> => {
  const raw = unwrap<{
    total_claims: number;
    total_pkr: number;
    pkr_under_review?: number;
    pkr_escalated?: number;
    pkr_approved?: number;
    pkr_rejected?: number;
    counts_by_status?: Record<string, number>;
    pkr_by_status?: Record<string, number>;
    risk_mix?: Record<string, number>;
    top_5_risky_hospitals?: DashboardSummary["top_5_risky_hospitals"];
    daily_series?: DashboardSummary["daily_series"];
  }>(await apiClient.get("/dashboard/summary"));

  const counts = raw.counts_by_status || {};
  const pkr = raw.pkr_by_status || {};
  const risk = raw.risk_mix || {};

  return {
    total_claims: raw.total_claims ?? 0,
    submitted_claims: counts.SUBMITTED ?? 0,
    under_review_claims: counts.UNDER_REVIEW ?? 0,
    escalated_claims: counts.ESCALATED ?? 0,
    approved_claims: counts.APPROVED ?? 0,
    rejected_claims: counts.REJECTED ?? 0,
    total_amount_pkr: raw.total_pkr ?? 0,
    approved_amount_pkr: raw.pkr_approved ?? pkr.APPROVED ?? 0,
    pkr_under_review: raw.pkr_under_review ?? pkr.UNDER_REVIEW ?? 0,
    pkr_escalated: raw.pkr_escalated ?? pkr.ESCALATED ?? 0,
    pkr_approved: raw.pkr_approved ?? pkr.APPROVED ?? 0,
    pkr_rejected: raw.pkr_rejected ?? pkr.REJECTED ?? 0,
    critical_risk_count: risk.CRITICAL ?? 0,
    high_risk_count: risk.HIGH ?? 0,
    medium_risk_count: risk.MEDIUM ?? 0,
    low_risk_count: risk.LOW ?? 0,
    top_5_risky_hospitals: raw.top_5_risky_hospitals || [],
    daily_series: raw.daily_series || [],
    recent_transactions: [],
  };
};

export const realGetPackages = async (): Promise<Package[]> => {
  return unwrap<Package[]>(await apiClient.get("/packages"));
};

export const realGetHospitals = async (): Promise<Hospital[]> => {
  return unwrap<Hospital[]>(await apiClient.get("/hospitals"));
};

export const realGetClaims = async (params?: {
  page?: number;
  size?: number;
  status?: number;
  risk_level?: string;
  hospital_id?: string;
  search?: string;
}): Promise<Paginated<Claim>> => {
  const env = (await apiClient.get("/claims", { params })) as unknown as ApiEnvelope<Claim[]>;
  return {
    items: env.data || [],
    page: env.meta?.page ?? 1,
    size: env.meta?.size ?? 20,
    total: env.meta?.total ?? (env.data?.length || 0),
    pages: env.meta?.pages ?? 1,
  };
};

export const realGetClaimById = async (id: string): Promise<Claim> => {
  return unwrap<Claim>(await apiClient.get(`/claims/${id}`));
};

export const realSubmitClaim = async (payload: ClaimCreateRequest): Promise<Claim> => {
  const idempotencyKey =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return unwrap<Claim>(
    await apiClient.post("/claims", payload, {
      headers: { "Idempotency-Key": idempotencyKey },
    })
  );
};

export const realRunAiAnalysis = async (claimId: string): Promise<Analysis> => {
  return unwrap<Analysis>(await apiClient.post(`/claims/${claimId}/analyze`));
};

export const realGetClaimAnalysis = async (claimId: string): Promise<Analysis> => {
  return unwrap<Analysis>(await apiClient.get(`/claims/${claimId}/analysis`));
};

export const realRecordAuditorDecision = async (
  claimId: string,
  decision: ClaimStatus,
  reason_text: string
): Promise<{ claim_id: string; decision: ClaimStatus; tx_hash: string; blockchain_status: string }> => {
  return unwrap(await apiClient.post(`/claims/${claimId}/decisions`, { decision, reason_text }));
};

export const realVerifyClaimOnChain = async (
  claimId: string,
  fingerprint?: string
): Promise<VerifyResult> => {
  const raw = unwrap<{
    claim_id: string;
    result?: string;
    verdict?: string;
    verified?: boolean | null;
    local_fingerprint?: string;
    recomputed_fingerprint?: string;
    stored_fingerprint?: string;
    chain_fingerprint?: string | null;
    on_chain_fingerprint?: string | null;
  }>(await apiClient.post(`/claims/${claimId}/verify`, { fingerprint }));

  const onChain = raw.result ? raw.result !== "NOT_ON_CHAIN" : raw.verified !== null;
  return {
    claim_id: raw.claim_id,
    on_chain: onChain,
    status: 1 as ClaimStatus,
    fingerprint_match: raw.verified === true || raw.result === "VERIFIED",
    stored_fingerprint: raw.stored_fingerprint || raw.local_fingerprint || "",
    computed_fingerprint: raw.recomputed_fingerprint || raw.local_fingerprint || "",
  };
};

import { AuditLogEntry } from "../mocks/store";

export const realGetClaimBlockchainInfo = async (claimId: string) => {
  const raw = unwrap<{
    claim_id: string;
    on_chain_record?: { fingerprint?: string; status?: ClaimStatus; risk_score?: number } | null;
    status_events?: Array<{
      from_status: number;
      to_status: number;
      block_number?: number;
      tx_hash?: string;
    }>;
    transactions?: Array<{
      method: string;
      status: "PENDING" | "CONFIRMED" | "FAILED";
      tx_hash?: string;
      block_number?: number;
      created_at?: string;
      error_message?: string;
    }>;
  }>(await apiClient.get(`/claims/${claimId}/blockchain`));

  const history: AuditLogEntry[] = (raw.transactions || []).map((t) => ({
    action: t.method,
    fromStatus: 0 as ClaimStatus,
    toStatus: (raw.on_chain_record?.status ?? 1) as ClaimStatus,
    actor: t.method,
    timestamp: t.created_at || new Date().toISOString(),
    txHash: t.tx_hash,
    reason: t.error_message,
  }));

  return {
    claim_id: raw.claim_id || claimId,
    fingerprint: raw.on_chain_record?.fingerprint || "",
    status: (raw.on_chain_record?.status ?? 1) as ClaimStatus,
    risk_score: raw.on_chain_record?.risk_score ?? 0,
    network: "Avalanche Fuji",
    chain_id: Number(process.env.NEXT_PUBLIC_CHAIN_ID || 43113),
    contract_address: "",
    history,
  };
};

export const realVerifyPatientCnic = async (cnic_digits: string) => {
  const raw = unwrap<{
    claims: Array<{
      claim_id: string;
      claim_ref: string;
      package_name: string;
      admit_date: string;
      discharge_date: string;
      claim_amount_pkr: number;
      status: ClaimStatus;
      patient_confirmed: boolean | null;
    }>;
  }>(await apiClient.post("/patient/verify", { cnic_digits }));

  return (raw.claims || []).map((c) => ({
    claim_id: c.claim_id,
    claim_ref: c.claim_ref,
    package_name: c.package_name,
    hospital_name: "KP Sehat Card Facility",
    admit_date: c.admit_date,
    discharge_date: c.discharge_date,
    amount_pkr: c.claim_amount_pkr,
    status: c.status,
    patient_confirmed: c.patient_confirmed,
  }));
};

export const realSubmitPatientResponse = async (claimId: string, confirmed: boolean) => {
  const raw = unwrap<{
    claim_id: string;
    patient_confirmed: boolean;
    status: ClaimStatus;
    blockchain_status: string;
  }>(
    await apiClient.post("/patient/respond", {
      claim_id: claimId,
      confirmed,
    })
  );
  return {
    claim_id: raw.claim_id,
    confirmed: raw.patient_confirmed,
    status: raw.status,
    blockchain_status: raw.blockchain_status,
  };
};

export const realSubmitPatientComplaint = async (
  claimId: string,
  complaint_type: string,
  details: string
) => {
  const raw = unwrap<{
    id: string;
    claim_id: string;
    complaint_type: string;
    details: string;
    status: string;
    created_at: string;
  }>(
    await apiClient.post("/patient/complaints", {
      claim_id: claimId,
      complaint_type,
      details,
    })
  );
  return {
    complaint_id: raw.id,
    claim_id: raw.claim_id,
    complaint_type: raw.complaint_type,
    details: raw.details,
    status: raw.status,
    timestamp: raw.created_at,
  };
};

export const realTamperClaimDb = async (claimId: string, newAmountPkr: number) => {
  return unwrap<Claim>(
    await apiClient.post(`/demo/tamper-claim/${claimId}?new_amount_pkr=${newAmountPkr}`)
  );
};

export const realResetDemoDatabase = async () => {
  return unwrap<{ reset: boolean; message: string }>(await apiClient.post("/admin/demo/reset"));
};
