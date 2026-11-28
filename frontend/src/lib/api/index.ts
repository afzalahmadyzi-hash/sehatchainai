import {
  mockGetDashboardSummary,
  mockGetPackages,
  mockGetHospitals,
  mockGetClaims,
  mockGetClaimById,
  mockSubmitClaim,
  mockRunAiAnalysis,
  mockGetClaimAnalysis,
  mockRecordAuditorDecision,
  mockVerifyClaimOnChain,
  mockGetClaimBlockchainInfo,
  mockVerifyPatientCnic,
  mockSubmitPatientResponse,
  mockSubmitPatientComplaint,
  mockTamperClaimDb,
  mockResetDemoDatabase,
} from "../mocks";

import {
  realGetDashboardSummary,
  realGetPackages,
  realGetHospitals,
  realGetClaims,
  realGetClaimById,
  realSubmitClaim,
  realRunAiAnalysis,
  realGetClaimAnalysis,
  realRecordAuditorDecision,
  realVerifyClaimOnChain,
  realGetClaimBlockchainInfo,
  realVerifyPatientCnic,
  realSubmitPatientResponse,
  realSubmitPatientComplaint,
  realTamperClaimDb,
  realResetDemoDatabase,
} from "./real";

// Toggle mock vs real backend using env var. Defaults to TRUE for Phase 1.
const useMocks = process.env.NEXT_PUBLIC_USE_MOCKS !== "false";

export const getDashboardSummary = useMocks ? mockGetDashboardSummary : realGetDashboardSummary;
export const getPackages = useMocks ? mockGetPackages : realGetPackages;
export const getHospitals = useMocks ? mockGetHospitals : realGetHospitals;
export const getClaims = useMocks ? mockGetClaims : realGetClaims;
export const getClaimById = useMocks ? mockGetClaimById : realGetClaimById;
export const submitClaim = useMocks ? mockSubmitClaim : realSubmitClaim;
export const runAiAnalysis = useMocks ? mockRunAiAnalysis : realRunAiAnalysis;
export const getClaimAnalysis = useMocks ? mockGetClaimAnalysis : realGetClaimAnalysis;
export const recordAuditorDecision = useMocks ? mockRecordAuditorDecision : realRecordAuditorDecision;
export const verifyClaimOnChain = useMocks ? mockVerifyClaimOnChain : realVerifyClaimOnChain;
export const getClaimBlockchainInfo = useMocks ? mockGetClaimBlockchainInfo : realGetClaimBlockchainInfo;
export const verifyPatientCnic = useMocks ? mockVerifyPatientCnic : realVerifyPatientCnic;
export const submitPatientResponse = useMocks ? mockSubmitPatientResponse : realSubmitPatientResponse;
export const submitPatientComplaint = useMocks ? mockSubmitPatientComplaint : realSubmitPatientComplaint;
export const tamperClaimDb = useMocks ? mockTamperClaimDb : realTamperClaimDb;
export const resetDemoDatabase = useMocks ? mockResetDemoDatabase : realResetDemoDatabase;
