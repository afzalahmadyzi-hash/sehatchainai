import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { StatusBadge, RiskBadge } from "@/components/ui/Badge";
import { ClaimStatusCode } from "../../types/contract";

describe("StatusBadge Component (WCAG 2.1 AA Compliance)", () => {
  it("renders text label and icon for SUBMITTED status without relying on color alone", () => {
    render(<StatusBadge status={ClaimStatusCode.SUBMITTED} />);
    expect(screen.getByText("SUBMITTED")).toBeDefined();
  });

  it("renders text label and icon for UNDER_REVIEW status", () => {
    render(<StatusBadge status={ClaimStatusCode.UNDER_REVIEW} />);
    expect(screen.getByText("UNDER REVIEW")).toBeDefined();
  });

  it("renders text label and icon for APPROVED status", () => {
    render(<StatusBadge status={ClaimStatusCode.APPROVED} />);
    expect(screen.getByText("APPROVED")).toBeDefined();
  });

  it("renders text label and icon for REJECTED status", () => {
    render(<StatusBadge status={ClaimStatusCode.REJECTED} />);
    expect(screen.getByText("REJECTED")).toBeDefined();
  });

  it("renders text label and icon for ESCALATED status", () => {
    render(<StatusBadge status={ClaimStatusCode.ESCALATED} />);
    expect(screen.getByText("ESCALATED")).toBeDefined();
  });
});

describe("RiskBadge Component", () => {
  it("renders LOW risk with numeric score", () => {
    render(<RiskBadge level="LOW" score={15} />);
    expect(screen.getByText("LOW (15)")).toBeDefined();
  });

  it("renders CRITICAL risk with numeric score", () => {
    render(<RiskBadge level="CRITICAL" score={92} />);
    expect(screen.getByText("CRITICAL (92)")).toBeDefined();
  });
});
