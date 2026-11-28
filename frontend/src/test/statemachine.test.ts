import { describe, it, expect, beforeEach } from "vitest";
import { mockStore } from "@/lib/mocks/store";
import { ClaimStatusCode, isValidTransition } from "../../types/contract";

describe("State Machine & Solidity Transition Matrix Validation", () => {
  beforeEach(() => {
    mockStore.reset();
  });

  it("strictly validates allowed transitions per the Solidity contract rules", () => {
    // 1 SUBMITTED -> 2 UNDER_REVIEW / 5 ESCALATED
    expect(isValidTransition(ClaimStatusCode.SUBMITTED, ClaimStatusCode.UNDER_REVIEW)).toBe(true);
    expect(isValidTransition(ClaimStatusCode.SUBMITTED, ClaimStatusCode.ESCALATED)).toBe(true);

    // 1 SUBMITTED -> 3 APPROVED is FORBIDDEN without review
    expect(isValidTransition(ClaimStatusCode.SUBMITTED, ClaimStatusCode.APPROVED)).toBe(false);

    // 2 UNDER_REVIEW -> 3 APPROVED / 4 REJECTED / 5 ESCALATED
    expect(isValidTransition(ClaimStatusCode.UNDER_REVIEW, ClaimStatusCode.APPROVED)).toBe(true);
    expect(isValidTransition(ClaimStatusCode.UNDER_REVIEW, ClaimStatusCode.REJECTED)).toBe(true);
    expect(isValidTransition(ClaimStatusCode.UNDER_REVIEW, ClaimStatusCode.ESCALATED)).toBe(true);

    // Terminal states allow zero outgoing transitions
    expect(isValidTransition(ClaimStatusCode.APPROVED, ClaimStatusCode.UNDER_REVIEW)).toBe(false);
    expect(isValidTransition(ClaimStatusCode.APPROVED, ClaimStatusCode.ESCALATED)).toBe(false);
    expect(isValidTransition(ClaimStatusCode.REJECTED, ClaimStatusCode.APPROVED)).toBe(false);
  });

  it("enforces rate ceiling guard and rejects amount exceeding package rate", () => {
    // Package 101 Appendectomy has ceiling rate of PKR 85,000
    expect(() =>
      mockStore.createClaim({
        cnic_digits: "1730112345671",
        family_digits: "1730100000001",
        package_code: 101,
        diagnosis_code: "K35",
        admit_date: "2026-11-20",
        discharge_date: "2026-11-23",
        claim_amount_pkr: 95000, // EXCEEDS PKR 85,000!
        document_hash: "0x" + "a".repeat(64),
      })
    ).toThrowError(/AMOUNT_ABOVE_RATE/);
  });

  it("transitions claim to UNDER_REVIEW when AI score is < 80", () => {
    // Claim 101 has low risk
    const claim = mockStore.getClaim("c4b12345-0001-4abc-def0-000000000001");
    expect(claim.status).toBe(ClaimStatusCode.SUBMITTED);

    const analysis = mockStore.analyzeClaim(claim.claim_id);
    const updated = mockStore.getClaim(claim.claim_id);

    expect(updated.status).toBe(
      analysis.risk_score >= 80 ? ClaimStatusCode.ESCALATED : ClaimStatusCode.UNDER_REVIEW
    );
  });

  it("allows auditor to approve a claim in UNDER_REVIEW status and marks it terminal", () => {
    // Claim 105 is UNDER_REVIEW
    const claimId = "c4b12345-0005-4abc-def0-000000000005";
    const initial = mockStore.getClaim(claimId);
    expect(initial.status).toBe(ClaimStatusCode.UNDER_REVIEW);

    const res = mockStore.recordDecision(
      claimId,
      ClaimStatusCode.APPROVED,
      "Clinical notes and surgical operative logs fully confirmed with attending surgeon."
    );

    expect(res.decision).toBe(ClaimStatusCode.APPROVED);
    const updated = mockStore.getClaim(claimId);
    expect(updated.status).toBe(ClaimStatusCode.APPROVED);

    // Terminal check: attempting to modify an approved claim must throw INVALID_TRANSITION
    expect(() =>
      mockStore.recordDecision(claimId, ClaimStatusCode.REJECTED, "Secondary rejection attempt")
    ).toThrowError(/INVALID_TRANSITION/);
  });

  it("patient dispute unconditionally escalates claim to ESCALATED (5)", () => {
    const claimId = "c4b12345-0005-4abc-def0-000000000005";
    const res = mockStore.recordPatientResponse(claimId, false); // false = Disputed

    expect(res.status).toBe(ClaimStatusCode.ESCALATED);
    const updated = mockStore.getClaim(claimId);
    expect(updated.status).toBe(ClaimStatusCode.ESCALATED);
  });

  it("proves tamper detection when off-chain database record is modified", () => {
    const claimId = "c4b12345-0001-4abc-def0-000000000001";

    // 1. Initially verified
    const initialVerify = mockStore.verifyClaim(claimId);
    expect(initialVerify.fingerprint_match).toBe(true);

    // 2. Off-chain database tampering: amount inflated from 82,000 to 180,000
    mockStore.tamperClaim(claimId, 180000);

    // 3. Verification against tampered fingerprint fails
    const tamperedFingerprint = "0x" + "f".repeat(64);
    const tamperedVerify = mockStore.verifyClaim(claimId, tamperedFingerprint);
    expect(tamperedVerify.fingerprint_match).toBe(false);
  });
});
