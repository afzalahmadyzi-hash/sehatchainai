import { describe, it, expect } from "vitest";
import { z } from "zod";

const claimFormSchema = z
  .object({
    cnic_digits: z
      .string()
      .regex(/^\d{13}$/, "Patient CNIC must be exactly 13 digits without dashes"),
    family_digits: z
      .string()
      .regex(/^\d{13}$/, "Family Head CNIC must be exactly 13 digits without dashes"),
    package_code: z.coerce.number().min(101).max(115),
    diagnosis_code: z.string().min(3).max(8),
    admit_date: z.string().min(10),
    discharge_date: z.string().min(10),
    claim_amount_pkr: z.coerce.number().int().positive(),
    document_hash: z.string().min(32),
  })
  .refine(
    (data) => new Date(data.discharge_date) >= new Date(data.admit_date),
    {
      message: "Discharge date cannot precede admission date",
      path: ["discharge_date"],
    }
  );

describe("ClaimForm Zod Schema Validation", () => {
  it("passes validation with well-formed hospital claim data", () => {
    const validData = {
      cnic_digits: "1730112345671",
      family_digits: "1730100000001",
      package_code: 101,
      diagnosis_code: "K35",
      admit_date: "2026-11-20",
      discharge_date: "2026-11-23",
      claim_amount_pkr: 82000,
      document_hash: "a".repeat(64),
    };

    const result = claimFormSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it("fails if CNIC has dashes or is not 13 digits", () => {
    const invalidCnic = {
      cnic_digits: "17301-1234567-1", // Contains dashes
      family_digits: "1730100000001",
      package_code: 101,
      diagnosis_code: "K35",
      admit_date: "2026-11-20",
      discharge_date: "2026-11-23",
      claim_amount_pkr: 82000,
      document_hash: "a".repeat(64),
    };

    const result = claimFormSchema.safeParse(invalidCnic);
    expect(result.success).toBe(false);
  });

  it("fails if discharge date precedes admission date", () => {
    const invalidDates = {
      cnic_digits: "1730112345671",
      family_digits: "1730100000001",
      package_code: 101,
      diagnosis_code: "K35",
      admit_date: "2026-11-25",
      discharge_date: "2026-11-20", // Before admit date!
      claim_amount_pkr: 82000,
      document_hash: "a".repeat(64),
    };

    const result = claimFormSchema.safeParse(invalidDates);
    expect(result.success).toBe(false);
  });

  it("fails if claim amount is zero or negative", () => {
    const invalidAmount = {
      cnic_digits: "1730112345671",
      family_digits: "1730100000001",
      package_code: 101,
      diagnosis_code: "K35",
      admit_date: "2026-11-20",
      discharge_date: "2026-11-23",
      claim_amount_pkr: 0,
      document_hash: "a".repeat(64),
    };

    const result = claimFormSchema.safeParse(invalidAmount);
    expect(result.success).toBe(false);
  });
});
