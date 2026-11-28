"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getClaims, getDashboardSummary } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBadge, RiskBadge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { StatCardSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { formatPKR } from "@/lib/utils";
import Link from "next/link";
import {
  ShieldAlert,
  AlertTriangle,
  Clock,
  ArrowRight,
  RefreshCw,
  Search,
} from "lucide-react";
import { ClaimStatusCode } from "../../../types/contract";

export default function AuditorQueuePage() {
  const [statusFilter, setStatusFilter] = React.useState<string>("AUDIT_PRIORITY");
  const [riskFilter, setRiskFilter] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState<string>("");

  const { data: summary, isLoading: summaryLoading } = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: getDashboardSummary,
  });

  const { data: claimsData, isLoading: claimsLoading, refetch, isFetching } = useQuery({
    queryKey: ["auditor-queue", statusFilter, riskFilter, searchQuery],
    queryFn: () =>
      getClaims({
        size: 20,
        status:
          statusFilter === "ESCALATED_ONLY"
            ? ClaimStatusCode.ESCALATED
            : statusFilter === "UNDER_REVIEW_ONLY"
            ? ClaimStatusCode.UNDER_REVIEW
            : undefined,
        risk_level: riskFilter !== "ALL" ? riskFilter : undefined,
        search: searchQuery || undefined,
      }),
  });

  // Filter list to priority audit items if default selected
  const displayItems = React.useMemo(() => {
    if (!claimsData?.items) return [];
    if (statusFilter === "AUDIT_PRIORITY") {
      // Focus on ESCALATED first, then UNDER_REVIEW
      return claimsData.items.filter(
        (c) => c.status === ClaimStatusCode.ESCALATED || c.status === ClaimStatusCode.UNDER_REVIEW
      );
    }
    return claimsData.items;
  }, [claimsData, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-purple-700 uppercase tracking-wider font-mono">
            <ShieldAlert className="w-4 h-4" />
            <span>Forensic Medical Audit Console</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight mt-1">
            Auditor Investigation Queue
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Strict human-in-the-loop audit. AI agents may only score or escalate claims; only human auditors may APPROVE or REJECT.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isFetching}
          className="flex items-center gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
          <span>Refresh Queue</span>
        </Button>
      </div>

      {/* Audit KPI Cards */}
      {summaryLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
      ) : summary ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="border-purple-200 bg-purple-50/40">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-purple-700 uppercase tracking-wider">
                  Mandatory Escalations
                </span>
                <p className="text-2xl font-black text-purple-900 mt-1">
                  {summary.escalated_claims}
                </p>
                <p className="text-[11px] text-purple-700 mt-0.5">
                  AI score $\ge$ 80 or Patient Disputes
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-amber-200 bg-amber-50/40">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-amber-700 uppercase tracking-wider">
                  Under Forensic Review
                </span>
                <p className="text-2xl font-black text-amber-900 mt-1">
                  {summary.under_review_claims}
                </p>
                <p className="text-[11px] text-amber-700 mt-0.5">
                  Awaiting auditor final verdict
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-rose-200 bg-rose-50/40">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-rose-700 uppercase tracking-wider">
                  Critical Fraud Flags
                </span>
                <p className="text-2xl font-black text-rose-900 mt-1">
                  {summary.critical_risk_count}
                </p>
                <p className="text-[11px] text-rose-700 mt-0.5">
                  Severe statistical or clinical anomalies
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
                <ShieldAlert className="w-5 h-5" />
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Filters Toolbar */}
      <Card className="shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search Claim Ref (SC-...) or Diagnosis..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </div>

            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="AUDIT_PRIORITY">Priority: Escalated & Under Review</option>
              <option value="ESCALATED_ONLY">Escalated Only (Flagged)</option>
              <option value="UNDER_REVIEW_ONLY">Under Review Only</option>
              <option value="ALL">All Claim Records</option>
            </Select>

            <Select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
            >
              <option value="ALL">All Risk Levels</option>
              <option value="CRITICAL">Critical Risk (80–100)</option>
              <option value="HIGH">High Risk (60–79)</option>
              <option value="MEDIUM">Medium Risk (30–59)</option>
              <option value="LOW">Low Risk (0–29)</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Queue Table */}
      <Card className="shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle>Claims Awaiting Auditor Investigation</CardTitle>
          <CardDescription>
            Sorted strictly by triage priority: ESCALATED claims at top, followed by highest AI fraud risk score.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {claimsLoading ? (
            <div className="p-6">
              <TableSkeleton rows={6} />
            </div>
          ) : displayItems.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                  <tr>
                    <th className="px-5 py-3">Claim Ref</th>
                    <th className="px-5 py-3">Package / Diagnosis</th>
                    <th className="px-5 py-3">Billed PKR</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">AI Risk Score</th>
                    <th className="px-5 py-3">Verification Alert</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayItems.map((claim) => (
                    <tr
                      key={claim.claim_id}
                      className={`hover:bg-slate-50/80 transition ${
                        claim.status === ClaimStatusCode.ESCALATED ? "bg-purple-50/20" : ""
                      }`}
                    >
                      <td className="px-5 py-3.5 font-mono font-bold text-slate-900">
                        {claim.claim_ref}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="font-semibold text-slate-800">Pkg {claim.package_code}</span>
                        <span className="text-slate-400 ml-1.5 font-mono">({claim.diagnosis_code})</span>
                      </td>
                      <td className="px-5 py-3.5 font-mono font-bold text-slate-900">
                        {formatPKR(claim.claim_amount_pkr)}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={claim.status} />
                      </td>
                      <td className="px-5 py-3.5">
                        <RiskBadge level={claim.risk_level} score={claim.risk_score} />
                      </td>
                      <td className="px-5 py-3.5">
                        {claim.patient_confirmed === false ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            PATIENT DISPUTED
                          </span>
                        ) : claim.risk_score >= 80 ? (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                            AI ESCALATED ($\ge 80$)
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Routine audit</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/auditor/claims/${claim.claim_id}`}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm transition"
                        >
                          <span>Investigate</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center text-slate-500">
              <p className="text-sm font-semibold">No claims in investigation queue.</p>
              <p className="text-xs text-slate-400 mt-1">
                All prioritized claims have received auditor decisions.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
