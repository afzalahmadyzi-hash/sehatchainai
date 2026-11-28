import {
  Claim,
  Hospital,
  Package,
  Analysis,
  BlockchainTx,
  ClaimStatusCode,
  ClaimStatus,
  VerifyResult,
  Finding,
  ApiError,
  isValidTransition,
} from "../../../types/contract";
import {
  INITIAL_CLAIMS,
  INITIAL_HOSPITALS,
  INITIAL_PACKAGES,
  INITIAL_ANALYSES,
  INITIAL_TRANSACTIONS,
} from "./data";

export interface AuditLogEntry {
  fromStatus: ClaimStatus;
  toStatus: ClaimStatus;
  actor: string;
  timestamp: string;
  reason?: string;
  tx_hash?: string;
}

function createApiError(code: string, message: string, status = 400): Error & ApiError {
  const err = new Error(`${code}: ${message}`) as Error & ApiError;
  err.code = code;
  err.status = status;
  err.message = `${code}: ${message}`;
  return err;
}

class MockStore {
  private claims: Map<string, Claim> = new Map();
  private hospitals: Map<string, Hospital> = new Map();
  private packages: Map<number, Package> = new Map();
  private analyses: Map<string, Analysis[]> = new Map();
  private transactions: BlockchainTx[] = [];
  private auditLogs: Map<string, AuditLogEntry[]> = new Map();

  constructor() {
    this.reset();
  }

  public reset() {
    this.claims.clear();
    this.hospitals.clear();
    this.packages.clear();
    this.analyses.clear();
    this.transactions = [...INITIAL_TRANSACTIONS];
    this.auditLogs.clear();

    INITIAL_HOSPITALS.forEach((h) => this.hospitals.set(h.id, { ...h }));
    INITIAL_PACKAGES.forEach((p) => this.packages.set(p.code, { ...p }));
    INITIAL_CLAIMS.forEach((c) => {
      this.claims.set(c.claim_id, { ...c });
      this.auditLogs.set(c.claim_id, [
        {
          fromStatus: ClaimStatusCode.NONE,
          toStatus: ClaimStatusCode.SUBMITTED,
          actor: "Hospital (0x7099...)",
          timestamp: c.created_at,
          tx_hash: "0xMOCK_TX_" + c.claim_id.slice(-8),
        },
      ]);
    });

    Object.entries(INITIAL_ANALYSES).forEach(([id, analysis]) => {
      this.analyses.set(id, [{ ...analysis }]);
    });
  }

  // --- Hospitals & Packages ---
  public getHospitals(): Hospital[] {
    return Array.from(this.hospitals.values());
  }

  public getPackages(): Package[] {
    return Array.from(this.packages.values());
  }

  // Internal mutable claim accessor
  private getInternalClaim(idOrRef: string): Claim {
    const claim =
      this.claims.get(idOrRef) ||
      Array.from(this.claims.values()).find((c) => c.claim_ref === idOrRef);
    if (!claim) {
      throw createApiError("CLAIM_NOT_FOUND", `Claim ${idOrRef} not found.`, 404);
    }
    return claim;
  }

  // Public immutable clone getter
  public getClaim(idOrRef: string): Claim {
    return { ...this.getInternalClaim(idOrRef) };
  }

  // --- Claims Queries ---
  public getClaims(filters?: {
    page?: number;
    size?: number;
    status?: number;
    risk_level?: string;
    hospital_id?: string;
    search?: string;
  }): { items: Claim[]; total: number; page: number; size: number; pages: number } {
    let list = Array.from(this.claims.values());

    if (filters?.status !== undefined) {
      list = list.filter((c) => c.status === filters.status);
    }
    if (filters?.risk_level) {
      list = list.filter((c) => c.risk_level === filters.risk_level);
    }
    if (filters?.hospital_id) {
      list = list.filter((c) => c.hospital_id === filters.hospital_id);
    }
    if (filters?.search) {
      const q = filters.search.toLowerCase();
      list = list.filter(
        (c) =>
          c.claim_ref.toLowerCase().includes(q) ||
          c.diagnosis_code.toLowerCase().includes(q)
      );
    }

    // Sort: Escalated first, then highest risk, then newest
    list.sort((a, b) => {
      if (a.status === ClaimStatusCode.ESCALATED && b.status !== ClaimStatusCode.ESCALATED) return -1;
      if (b.status === ClaimStatusCode.ESCALATED && a.status !== ClaimStatusCode.ESCALATED) return 1;
      if (b.risk_score !== a.risk_score) return b.risk_score - a.risk_score;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    const page = filters?.page || 1;
    const size = filters?.size || 10;
    const total = list.length;
    const pages = Math.ceil(total / size) || 1;
    const start = (page - 1) * size;
    const items = list.slice(start, start + size).map((c) => ({ ...c }));

    return { items, total, page, size, pages };
  }

  // --- Claim Submission (Hospital Role) ---
  public createClaim(payload: {
    cnic_digits: string;
    family_digits: string;
    package_code: number;
    diagnosis_code: string;
    procedure_details?: string;
    admit_date: string;
    discharge_date: string;
    claim_amount_pkr: number;
    document_hash: string;
  }): Claim {
    const pkg = this.packages.get(payload.package_code);
    if (!pkg) {
      throw createApiError(
        "PACKAGE_NOT_FOUND",
        `Package code ${payload.package_code} is not recognized by the Sehat Card catalog.`,
        400
      );
    }

    // Contract-Enforced Rate Ceiling Guard
    if (payload.claim_amount_pkr > pkg.rate_pkr) {
      throw createApiError(
        "AMOUNT_ABOVE_RATE",
        `Claim amount (PKR ${payload.claim_amount_pkr.toLocaleString()}) exceeds package ceiling rate of PKR ${pkg.rate_pkr.toLocaleString()} for ${pkg.name}. Smart contract registerClaim will revert.`,
        400
      );
    }

    if (new Date(payload.discharge_date) < new Date(payload.admit_date)) {
      throw createApiError("INVALID_DATES", "Discharge date cannot precede admission date.", 400);
    }

    const claim_id = "c4b12345-" + Math.random().toString(36).substring(2, 6) + "-4abc-def0-" + Date.now().toString(16).padStart(12, "0");
    const count = this.claims.size + 1;
    const claim_ref = `SC-2026-${count.toString().padStart(6, "0")}`;

    const patient_ref = "0x" + Math.random().toString(16).substring(2).padStart(64, "1");
    const family_ref = "0x" + Math.random().toString(16).substring(2).padStart(64, "0");
    const fingerprint = "0x" + Math.random().toString(16).substring(2).padStart(64, "a");

    const newClaim: Claim = {
      claim_id,
      claim_ref,
      hospital_id: INITIAL_HOSPITALS[0].id,
      patient_ref,
      family_ref,
      package_code: payload.package_code,
      diagnosis_code: payload.diagnosis_code,
      procedure_details: payload.procedure_details,
      admit_date: payload.admit_date,
      discharge_date: payload.discharge_date,
      claim_amount_pkr: payload.claim_amount_pkr,
      document_hash: payload.document_hash,
      status: ClaimStatusCode.SUBMITTED,
      risk_score: 0,
      risk_level: "LOW",
      fingerprint,
      patient_confirmed: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    this.claims.set(claim_id, newClaim);

    const txHash = `0xMOCK_TX_${Math.random().toString(16).substring(2, 10)}${Date.now().toString(16)}`;
    this.transactions.unshift({
      id: "tx-" + Math.random().toString(36).substring(2, 7),
      claim_id,
      tx_hash: txHash,
      status: "CONFIRMED",
      method: "registerClaim",
      block_number: 36814500 + this.transactions.length,
      created_at: new Date().toISOString(),
    });

    this.auditLogs.set(claim_id, [
      {
        fromStatus: ClaimStatusCode.NONE,
        toStatus: ClaimStatusCode.SUBMITTED,
        actor: "Hospital Wallet (0x7099...)",
        timestamp: new Date().toISOString(),
        tx_hash: txHash,
      },
    ]);

    return { ...newClaim };
  }

  // --- AI Analysis (Agent Role) ---
  public analyzeClaim(claimId: string): Analysis {
    const claim = this.getInternalClaim(claimId);

    const pkg = this.packages.get(claim.package_code);
    let risk_score = 15;
    const flags: Finding[] = [];

    if (claim.claim_amount_pkr >= (pkg?.rate_pkr || 0) * 0.95) {
      risk_score += 25;
      flags.push({
        code: "RATE_CEILING_MAXED",
        severity: "MEDIUM",
        weight: 25,
        description: `Billed amount is at or near the 100% ceiling rate for ${pkg?.name}.`,
        category: "Billing Pattern",
        evidence: {
          rate_cap_pkr: pkg?.rate_pkr || 0,
          billed_pkr: claim.claim_amount_pkr,
        },
      });
    }

    if (claim.package_code === 106 || claim.package_code === 109) {
      risk_score += 45;
      flags.push({
        code: "HIGH_COST_SURGICAL_AUDIT",
        severity: "HIGH",
        weight: 45,
        description: "High-cost specialty surgery flagged for mandatory clinical confirmation.",
        category: "Surgical Review",
        evidence: {
          package_code: claim.package_code,
          claimed_amount: claim.claim_amount_pkr,
        },
      });
    }

    risk_score = Math.min(100, Math.max(5, risk_score));

    let risk_level: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" = "LOW";
    if (risk_score >= 80) risk_level = "CRITICAL";
    else if (risk_score >= 60) risk_level = "HIGH";
    else if (risk_score >= 30) risk_level = "MEDIUM";

    // Enforce contract transition: score >= 80 -> ESCALATED (5); score < 80 -> UNDER_REVIEW (2)
    const targetStatus = risk_score >= 80 ? ClaimStatusCode.ESCALATED : ClaimStatusCode.UNDER_REVIEW;

    claim.risk_score = risk_score;
    claim.risk_level = risk_level;
    const prevStatus = claim.status;
    claim.status = targetStatus;
    claim.updated_at = new Date().toISOString();

    const analysisHash = `0xMOCK_HASH_${Math.random().toString(16).substring(2, 10)}${Date.now().toString(16)}`;

    const analysis: Analysis = {
      claim_id: claimId,
      version: 1,
      risk_score,
      risk_level,
      flags,
      breakdown: {
        base_score: risk_score,
        flags_triggered: flags.length,
        package_code: claim.package_code,
        claimed_amount: claim.claim_amount_pkr,
        rate_ceiling: pkg?.rate_pkr || 0,
      },
      patient_summary: `Your claim for ${pkg?.name} (PKR ${claim.claim_amount_pkr.toLocaleString()}) was evaluated by SehatChain AI with a risk score of ${risk_score}/100. Status moved to ${targetStatus === ClaimStatusCode.ESCALATED ? "ESCALATED" : "UNDER REVIEW"}.`,
      auditor_summary: `AI Automated Analysis Report: Claim evaluated with composite fraud score of ${risk_score}/100 (${risk_level}). ${flags.length} risk flags detected. Assigned to ${targetStatus === ClaimStatusCode.ESCALATED ? "senior forensic queue" : "routine verification"}.`,
      analysis_hash: analysisHash,
      created_at: new Date().toISOString(),
    };

    this.analyses.set(claimId, [analysis]);

    const txHash = `0xMOCK_TX_${Math.random().toString(16).substring(2, 10)}${Date.now().toString(16)}`;
    this.transactions.unshift({
      id: "tx-" + Math.random().toString(36).substring(2, 7),
      claim_id: claimId,
      tx_hash: txHash,
      status: "CONFIRMED",
      method: "recordAnalysis",
      block_number: 36814600 + this.transactions.length,
      created_at: new Date().toISOString(),
    });

    const logs = this.auditLogs.get(claimId) || [];
    logs.push({
      fromStatus: prevStatus,
      toStatus: targetStatus,
      actor: "AI Agent Service (AGENT_ROLE)",
      timestamp: new Date().toISOString(),
      reason: `Automated scoring complete (score: ${risk_score})`,
      tx_hash: txHash,
    });
    this.auditLogs.set(claimId, logs);

    return analysis;
  }

  public getClaimAnalysis(claimId: string): Analysis {
    const list = this.analyses.get(claimId);
    if (!list || list.length === 0) {
      return this.analyzeClaim(claimId);
    }
    return list[list.length - 1];
  }

  // --- Auditor Decisions (Human in the Loop) ---
  public recordDecision(
    claimId: string,
    decision: ClaimStatus,
    reason_text: string
  ): { claim_id: string; decision: ClaimStatus; tx_hash: string; blockchain_status: string } {
    const claim = this.getInternalClaim(claimId);

    // Decision must be in {3 APPROVED, 4 REJECTED, 5 ESCALATED}
    if (
      decision !== ClaimStatusCode.APPROVED &&
      decision !== ClaimStatusCode.REJECTED &&
      decision !== ClaimStatusCode.ESCALATED
    ) {
      throw createApiError(
        "INVALID_DECISION",
        `Decision code ${decision} is invalid. Certified auditors may only set APPROVED (3), REJECTED (4), or ESCALATED (5).`,
        400
      );
    }

    // Verify state transition against Solidity contract transition rules
    if (!isValidTransition(claim.status, decision)) {
      throw createApiError(
        "INVALID_TRANSITION",
        `Cannot transition claim ${claim.claim_ref} from status ${claim.status} to ${decision}. Terminal states (APPROVED/REJECTED) cannot be modified, and SUBMITTED claims cannot be approved without review.`,
        400
      );
    }

    const prevStatus = claim.status;
    claim.status = decision;
    claim.updated_at = new Date().toISOString();

    const txHash = `0xMOCK_TX_${Math.random().toString(16).substring(2, 10)}${Date.now().toString(16)}`;

    this.transactions.unshift({
      id: "tx-" + Math.random().toString(36).substring(2, 7),
      claim_id: claimId,
      tx_hash: txHash,
      status: "CONFIRMED",
      method: "recordDecision",
      block_number: 36814700 + this.transactions.length,
      created_at: new Date().toISOString(),
    });

    const logs = this.auditLogs.get(claimId) || [];
    logs.push({
      fromStatus: prevStatus,
      toStatus: decision,
      actor: "Auditor (AUDITOR_ROLE)",
      timestamp: new Date().toISOString(),
      reason: reason_text,
      tx_hash: txHash,
    });
    this.auditLogs.set(claimId, logs);

    return {
      claim_id: claimId,
      decision,
      tx_hash: txHash,
      blockchain_status: "CONFIRMED",
    };
  }

  // --- Patient Verification & Dispute (Relayer Role) ---
  public recordPatientResponse(claimId: string, confirmed: boolean) {
    const claim = this.getInternalClaim(claimId);

    if (claim.status === ClaimStatusCode.APPROVED || claim.status === ClaimStatusCode.REJECTED) {
      throw createApiError(
        "INVALID_TRANSITION",
        "Cannot record patient response on terminal claims.",
        400
      );
    }

    claim.patient_confirmed = confirmed;
    claim.updated_at = new Date().toISOString();

    const prevStatus = claim.status;
    let targetStatus = prevStatus;

    if (!confirmed) {
      targetStatus = ClaimStatusCode.ESCALATED;
      claim.status = ClaimStatusCode.ESCALATED;
      claim.risk_score = Math.max(85, claim.risk_score);
      claim.risk_level = "CRITICAL";
    }

    const txHash = `0xMOCK_TX_${Math.random().toString(16).substring(2, 10)}${Date.now().toString(16)}`;
    this.transactions.unshift({
      id: "tx-" + Math.random().toString(36).substring(2, 7),
      claim_id: claimId,
      tx_hash: txHash,
      status: "CONFIRMED",
      method: "recordPatientResponse",
      block_number: 36814750 + this.transactions.length,
      created_at: new Date().toISOString(),
    });

    const logs = this.auditLogs.get(claimId) || [];
    logs.push({
      fromStatus: prevStatus,
      toStatus: targetStatus,
      actor: "Patient Relayer (RELAYER_ROLE)",
      timestamp: new Date().toISOString(),
      reason: confirmed ? "Patient confirmed treatment" : "PATIENT DISPUTED TREATMENT via SMS",
      tx_hash: txHash,
    });
    this.auditLogs.set(claimId, logs);

    return {
      claim_id: claimId,
      confirmed,
      status: claim.status,
      blockchain_status: "CONFIRMED",
    };
  }

  // --- Verification & Tamper Detection ---
  public verifyClaim(claimId: string, providedFingerprint?: string): VerifyResult {
    const claim = this.getInternalClaim(claimId);
    const computedFingerprint = claim.fingerprint;

    const testFingerprint = providedFingerprint || computedFingerprint;
    const isMatch = claim.fingerprint === testFingerprint;

    return {
      claim_id: claim.claim_id,
      on_chain: true,
      status: claim.status,
      fingerprint_match: isMatch,
      stored_fingerprint: claim.fingerprint,
      computed_fingerprint: testFingerprint,
    };
  }

  // --- Demo Tamper Simulation (Step 6 of Demo Journey) ---
  public tamperClaim(claimId: string, tamperedAmount: number): Claim {
    const claim = this.getInternalClaim(claimId);
    claim.claim_amount_pkr = tamperedAmount;
    claim.updated_at = new Date().toISOString();
    return { ...claim };
  }

  // --- Dashboard Summary ---
  public getDashboardSummary() {
    const all = Array.from(this.claims.values());

    return {
      total_claims: all.length,
      submitted_claims: all.filter((c) => c.status === ClaimStatusCode.SUBMITTED).length,
      under_review_claims: all.filter((c) => c.status === ClaimStatusCode.UNDER_REVIEW).length,
      escalated_claims: all.filter((c) => c.status === ClaimStatusCode.ESCALATED).length,
      approved_claims: all.filter((c) => c.status === ClaimStatusCode.APPROVED).length,
      rejected_claims: all.filter((c) => c.status === ClaimStatusCode.REJECTED).length,
      total_amount_pkr: all.reduce((sum, c) => sum + c.claim_amount_pkr, 0),
      approved_amount_pkr: all
        .filter((c) => c.status === ClaimStatusCode.APPROVED)
        .reduce((sum, c) => sum + c.claim_amount_pkr, 0),
      critical_risk_count: all.filter((c) => c.risk_level === "CRITICAL").length,
      high_risk_count: all.filter((c) => c.risk_level === "HIGH").length,
      medium_risk_count: all.filter((c) => c.risk_level === "MEDIUM").length,
      low_risk_count: all.filter((c) => c.risk_level === "LOW").length,
      recent_transactions: this.transactions.slice(0, 8),
    };
  }

  public getAuditLogs(claimId: string): AuditLogEntry[] {
    return this.auditLogs.get(claimId) || [];
  }
}

// Global Singleton Instance
export const mockStore = new MockStore();
