import { mockStore } from "./store";
import {
  Claim,
  Package,
  Hospital,
  Analysis,
  DashboardSummary,
  VerifyResult,
  ClaimStatus,
  Paginated,
} from "../../../types/contract";

// Realistic artificial latency (300ms to 600ms)
const delay = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));

export const mockGetDashboardSummary = async (): Promise<DashboardSummary> => {
  await delay(350);
  return mockStore.getDashboardSummary();
};

export const mockGetPackages = async (): Promise<Package[]> => {
  await delay(300);
  return mockStore.getPackages();
};

export const mockGetHospitals = async (): Promise<Hospital[]> => {
  await delay(300);
  return mockStore.getHospitals();
};

export const mockGetClaims = async (params?: {
  page?: number;
  size?: number;
  status?: number;
  risk_level?: string;
  hospital_id?: string;
  search?: string;
}): Promise<Paginated<Claim>> => {
  await delay(450);
  return mockStore.getClaims(params);
};

export const mockGetClaimById = async (id: string): Promise<Claim> => {
  await delay(350);
  return mockStore.getClaim(id);
};

export const mockSubmitClaim = async (payload: {
  cnic_digits: string;
  family_digits: string;
  package_code: number;
  diagnosis_code: string;
  procedure_details?: string;
  admit_date: string;
  discharge_date: string;
  claim_amount_pkr: number;
  document_hash: string;
}): Promise<Claim> => {
  await delay(700);
  return mockStore.createClaim(payload);
};

export const mockRunAiAnalysis = async (claimId: string): Promise<Analysis> => {
  await delay(800);
  return mockStore.analyzeClaim(claimId);
};

export const mockGetClaimAnalysis = async (claimId: string): Promise<Analysis> => {
  await delay(400);
  return mockStore.getClaimAnalysis(claimId);
};

export const mockRecordAuditorDecision = async (
  claimId: string,
  decision: ClaimStatus,
  reason_text: string
): Promise<{ claim_id: string; decision: ClaimStatus; tx_hash: string; blockchain_status: string }> => {
  await delay(600);
  return mockStore.recordDecision(claimId, decision, reason_text);
};

export const mockVerifyClaimOnChain = async (
  claimId: string,
  fingerprint?: string
): Promise<VerifyResult> => {
  await delay(500);
  return mockStore.verifyClaim(claimId, fingerprint);
};

export const mockGetClaimBlockchainInfo = async (claimId: string) => {
  await delay(350);
  const claim = mockStore.getClaim(claimId);
  const auditLogs = mockStore.getAuditLogs(claimId);
  return {
    claim_id: claim.claim_id,
    fingerprint: claim.fingerprint,
    status: claim.status,
    risk_score: claim.risk_score,
    network: "Avalanche Fuji C-Chain",
    chain_id: 43113,
    contract_address: "0x4b78c8a14b3d8816c21e51f855d4911e3b2e7960",
    history: auditLogs,
  };
};

export const mockVerifyPatientCnic = async (cnic_digits: string) => {
  await delay(500);
  // Return claims matching synthetic patient or general active claims
  const { items } = mockStore.getClaims({ size: 3 });
  return items.map((c) => ({
    claim_id: c.claim_id,
    claim_ref: c.claim_ref,
    package_name: mockStore.getPackages().find((p) => p.code === c.package_code)?.name || "Procedure",
    hospital_name: mockStore.getHospitals().find((h) => h.id === c.hospital_id)?.name || "Teaching Hospital",
    admit_date: c.admit_date,
    discharge_date: c.discharge_date,
    amount_pkr: c.claim_amount_pkr,
    status: c.status,
    patient_confirmed: c.patient_confirmed,
  }));
};

export const mockSubmitPatientResponse = async (claimId: string, confirmed: boolean) => {
  await delay(600);
  return mockStore.recordPatientResponse(claimId, confirmed);
};

export const mockSubmitPatientComplaint = async (
  claimId: string,
  complaint_type: string,
  details: string
) => {
  await delay(500);
  return {
    complaint_id: "comp-" + Math.random().toString(36).substring(2, 8),
    claim_id: claimId,
    complaint_type,
    details,
    status: "LOGGED_ON_CHAIN",
    timestamp: new Date().toISOString(),
  };
};

export const mockTamperClaimDb = async (claimId: string, newAmountPkr: number) => {
  await delay(400);
  return mockStore.tamperClaim(claimId, newAmountPkr);
};

export const mockResetDemoDatabase = async () => {
  await delay(300);
  mockStore.reset();
  return { success: true, message: "Demo database reset to initial state." };
};
