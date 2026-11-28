"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getClaims } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StatusBadge, RiskBadge } from "@/components/ui/Badge";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { formatPKR } from "@/lib/utils";
import Link from "next/link";
import { Search, Filter, RefreshCw, ChevronLeft, ChevronRight, FilePlus } from "lucide-react";
import { ClaimStatusCode } from "../../../../types/contract";

export default function ClaimsRegistryPage() {
  const [page, setPage] = React.useState(1);
  const [pageSize] = React.useState(10);
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [riskFilter, setRiskFilter] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState<string>("");

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["claims-list", page, statusFilter, riskFilter, searchQuery],
    queryFn: () =>
      getClaims({
        page,
        size: pageSize,
        status: statusFilter !== "ALL" ? Number(statusFilter) : undefined,
        risk_level: riskFilter !== "ALL" ? riskFilter : undefined,
        search: searchQuery || undefined,
      }),
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">
            Claims Registry
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Cryptographic ledger of all Sehat Card healthcare claims recorded on Avalanche C-Chain.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>

          <Link href="/hospital/claims/new">
            <Button size="sm" className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
              <FilePlus className="w-4 h-4" />
              <span>New Claim</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <Card className="shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Search by Claim Ref (SC-...) or ICD..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
              />
            </div>

            {/* Status Filter */}
            <Select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Statuses</option>
              <option value={ClaimStatusCode.SUBMITTED}>1 — SUBMITTED</option>
              <option value={ClaimStatusCode.UNDER_REVIEW}>2 — UNDER REVIEW</option>
              <option value={ClaimStatusCode.APPROVED}>3 — APPROVED</option>
              <option value={ClaimStatusCode.REJECTED}>4 — REJECTED</option>
              <option value={ClaimStatusCode.ESCALATED}>5 — ESCALATED</option>
            </Select>

            {/* Risk Level Filter */}
            <Select
              value={riskFilter}
              onChange={(e) => {
                setRiskFilter(e.target.value);
                setPage(1);
              }}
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

      {/* Claims Table */}
      <Card className="shadow-sm">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6">
              <TableSkeleton rows={8} />
            </div>
          ) : data && data.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                  <tr>
                    <th className="px-5 py-3">Claim Ref</th>
                    <th className="px-5 py-3">Package / Diagnosis</th>
                    <th className="px-5 py-3">Admit → Discharge</th>
                    <th className="px-5 py-3">Amount</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Risk Assessment</th>
                    <th className="px-5 py-3">Verification</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.items.map((claim) => (
                    <tr key={claim.claim_id} className="hover:bg-slate-50 transition">
                      <td className="px-5 py-3.5 font-mono font-bold text-slate-900">
                        {claim.claim_ref}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="font-semibold text-slate-800">Pkg {claim.package_code}</span>
                        <span className="text-slate-400 ml-1.5 font-mono">({claim.diagnosis_code})</span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">
                        {claim.admit_date} → {claim.discharge_date}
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
                        {claim.patient_confirmed === true ? (
                          <span className="text-emerald-700 font-semibold text-[11px]">
                            ✓ Patient Confirmed
                          </span>
                        ) : claim.patient_confirmed === false ? (
                          <span className="text-rose-700 font-semibold text-[11px]">
                            ✗ Disputed
                          </span>
                        ) : (
                          <span className="text-slate-400 italic text-[11px]">
                            Pending SMS
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          href={`/claims/${claim.claim_id}`}
                          className="font-semibold text-emerald-600 hover:text-emerald-700 hover:underline"
                        >
                          View Detail →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-12 text-center text-slate-500">
              <p className="text-sm font-semibold">No claims found matching filters.</p>
              <p className="text-xs text-slate-400 mt-1">
                Try resetting search parameters or submit a new claim.
              </p>
            </div>
          )}

          {/* Pagination Controls */}
          {data && data.pages > 1 && (
            <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing page <span className="font-bold text-slate-800">{data.page}</span> of{" "}
                <span className="font-bold text-slate-800">{data.pages}</span> ({data.total} total)
              </span>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={data.page <= 1}
                  className="flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Previous</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(data.pages, p + 1))}
                  disabled={data.page >= data.pages}
                  className="flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
