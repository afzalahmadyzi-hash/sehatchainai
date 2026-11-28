import { describe, it, expect } from "vitest";
import { z } from "zod";

const decisionSchema = z.object({
  decision: z.coerce.number().refine((val) => [3, 4, 5].includes(val), {
    message: "Select an official decision (Approved, Rejected, or Escalated)",
  }),
  reason_text: z
    .string()
    .min(20, "Auditor rationale must be at least 20 characters explaining clinical/evidence basis"),
});

describe("Auditor DecisionForm Zod Validation", () => {
  it("passes validation with valid decision code and thorough clinical rationale", () => {
    const validData = {
      decision: 3, // APPROVED
      reason_text: "Clinical operative logs and surgical discharge verified directly with attending physician.",
    };

    const result = decisionSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it("fails if reason is less than 20 characters", () => {
    const shortReason = {
      decision: 4, // REJECTED
      reason_text: "Fraud suspected", // Only 15 characters
    };

    const result = decisionSchema.safeParse(shortReason);
    expect(result.success).toBe(false);
  });

  it("fails if decision code is invalid (e.g. 1 SUBMITTED or 2 UNDER_REVIEW)", () => {
    const invalidDecision = {
      decision: 1, // Cannot set status to 1!
      reason_text: "Attempting to reset status back to submitted for review.",
    };

    const result = decisionSchema.safeParse(invalidDecision);
    expect(result.success).toBe(false);
  });
});
