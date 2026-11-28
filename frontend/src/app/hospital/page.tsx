"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getClaims, getDashboardSummary } from "@/lib/api";
import { useAuth } from "@/lib/auth/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBadge, RiskBadge } from "@/components/ui/Badge";
import { StatCardSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { formatPKR } from "@/lib/utils";
import Link from "next/link";
import {
  FilePlus,
  FileText,
  Clock,
  ShieldAlert,
  Coins,
  ArrowUpRight,
  RefreshCw,
  Building2,
} from "lucide-react";

export default function HospitalDashboard() {
  const { user } = useAuth();
  const hospitalName = user?.hospital_name || "Khyber Teaching Hospital (Peshawar)";

  const {
    data: summary,
    isLoading: summaryLoading,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: getDashboardSummary,
  });

  const {
    data: claimsData,
    isLoading: claimsLoading,
    refetch: refetchClaims,
  } = useQuery({
    queryKey: ["hospital-claims-recent"],
    queryFn: () => getClaims({ size: 6 }),
  });

  const handleRefresh = () => {
    refetchSummary();
    refetchClaims();
  };

  return (
    <div className="space-y-8">
      {/* Hospital Identity Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 uppercase tracking-wider font-mono">
            <Building2 className="w-4 h-4" />
            <span>Empanelled Healthcare Facility</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight mt-1">
            {hospitalName}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Wallet Address: <span className="font-mono text-slate-700">0x7099...79C8</span> (HOSPITAL_ROLE)
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            className="flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync Chain</span>
          </Button>

          <Link href="/hospital/claims/new">
            <Button size="sm" className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
              <FilePlus className="w-4 h-4" />
              <span>Submit New Claim</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* Hospital Stat Cards */}
      {summaryLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
      ) : summary ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <span>Total Claims Submitted</span>
                <FileText className="w-4 h-4 text-blue-500" />
              </div>
              <div className="mt-3">
                <span className="text-2xl font-black text-slate-900">{summary.total_claims}</span>
                <p className="text-xs text-slate-500 mt-1">
                  {formatPKR(summary.total_amount_pkr)} billed
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <span>Under Review / Esc</span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-3">
                <span className="text-2xl font-black text-amber-700">
                  {summary.under_review_claims + summary.escalated_claims}
                </span>
                <p className="text-xs text-purple-600 mt-1 font-medium">
                  {summary.escalated_claims} flagged for audit
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <span>Approved Claims</span>
                <Coins className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-3">
                <span className="text-2xl font-black text-emerald-700">{summary.approved_claims}</span>
                <p className="text-xs text-emerald-600 mt-1 font-medium">
                  {formatPKR(summary.approved_amount_pkr)} cleared
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <span>Disputed / Rejected</span>
                <ShieldAlert className="w-4 h-4 text-rose-500" />
              </div>
              <div className="mt-3">
                <span className="text-2xl font-black text-rose-700">{summary.rejected_claims}</span>
                <p className="text-xs text-rose-600 mt-1 font-medium">
                  Policy or verification rejections
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Recent Claims Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle>Recent Hospital Submissions</CardTitle>
            <CardDescription>
              Claims fingerprinted on Avalanche C-Chain with cryptographic SHA-256 integrity.
            </CardDescription>
          </div>
          <Link
            href="/hospital/claims"
            className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 hover:underline flex items-center gap-1"
          >
            <span>View All Registry</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {claimsLoading ? (
            <div className="p-5">
              <TableSkeleton rows={5} />
            </div>
          ) : claimsData && claimsData.items.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                  <tr>
                    <th className="px-5 py-3">Claim Ref</th>
                    <th className="px-5 py-3">Package / Diagnosis</th>
                    <th className="px-5 py-3">Dates (UTC)</th>
                    <th className="px-5 py-3">Billed Amount</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">AI Risk</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {claimsData.items.map((claim) => (
                    <tr key={claim.claim_id} className="hover:bg-slate-50/80 transition">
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
            <div className="p-8 text-center text-slate-500 text-sm">
              No claims submitted yet. Click &ldquo;Submit New Claim&rdquo; to register a claim.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
