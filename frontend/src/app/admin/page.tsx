"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getDashboardSummary } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatCardSkeleton } from "@/components/ui/Skeleton";
import { TxTimeline, TimelineEntry } from "@/components/claims/TxTimeline";
import { formatPKR } from "@/lib/utils";
import Link from "next/link";
import {
  ShieldAlert,
  Building2,
  FileText,
  Clock,
  Coins,
  ArrowUpRight,
  Blocks,
  BarChart3,
  RefreshCw,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";

export default function AdminDashboardPage() {
  const { data: summary, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["admin-dashboard-summary"],
    queryFn: getDashboardSummary,
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="p-8 text-center bg-white rounded-xl border border-slate-200">
        <p className="text-sm font-semibold text-slate-800">Failed to load system dashboard.</p>
        <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-4">
          Retry
        </Button>
      </div>
    );
  }

  const statusChartData = [
    { name: "Submitted", count: summary.submitted_claims, fill: "#3b82f6" },
    { name: "Review", count: summary.under_review_claims, fill: "#f59e0b" },
    { name: "Escalated", count: summary.escalated_claims, fill: "#a855f7" },
    { name: "Approved", count: summary.approved_claims, fill: "#10b981" },
    { name: "Rejected", count: summary.rejected_claims, fill: "#ef4444" },
  ];

  const riskChartData = [
    { name: "Low Risk", value: summary.low_risk_count, color: "#10b981" },
    { name: "Medium Risk", value: summary.medium_risk_count, color: "#f59e0b" },
    { name: "High Risk", value: summary.high_risk_count, color: "#f97316" },
    { name: "Critical Risk", value: summary.critical_risk_count, color: "#ef4444" },
  ];

  return (
    <div className="space-y-8">
      {/* Admin Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 uppercase tracking-wider font-mono">
            <Blocks className="w-4 h-4" />
            <span>Khyber Pakhtunkhwa Sehat Card Governance</span>
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight mt-1">
            Provincial Program Oversight & AI Audit Summary
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Admin deployer authority (`DEFAULT_ADMIN_ROLE`). Monitoring empanelled hospitals, package caps, and immutable audit logs.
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
            <span>Sync</span>
          </Button>

          <Link href="/admin/hospitals">
            <Button size="sm" className="bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5">
              <Building2 className="w-4 h-4" />
              <span>Manage Hospitals</span>
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <span>Total Volume Billed</span>
              <FileText className="w-4 h-4 text-blue-500" />
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-slate-900">{summary.total_claims}</span>
              <p className="text-xs text-slate-500 mt-1 font-mono">
                {formatPKR(summary.total_amount_pkr)} total
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <span>Escalated / Anomalies</span>
              <ShieldAlert className="w-4 h-4 text-purple-500" />
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-purple-700">{summary.escalated_claims}</span>
              <p className="text-xs text-purple-600 mt-1 font-medium">
                {summary.critical_risk_count} critical anomalies blocked
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <span>Under Review</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-amber-700">{summary.under_review_claims}</span>
              <p className="text-xs text-amber-600 mt-1 font-medium">Awaiting auditor decision</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <span>Total Disbursed</span>
              <Coins className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-emerald-700">{summary.approved_claims}</span>
              <p className="text-xs text-emerald-600 mt-1 font-mono font-medium">
                {formatPKR(summary.approved_amount_pkr)} cleared
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Claims by Status Code (0–5)</CardTitle>
            <CardDescription>
              Real-time distribution across the Solidity state machine.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusChartData}>
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle>AI Risk Profile Breakdown</CardTitle>
            <CardDescription>
              Fraud risk categorizations scored by LangGraph + XGBoost.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-56 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={riskChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {riskChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex justify-center space-x-4 mt-2">
              {riskChartData.map((item) => (
                <div key={item.name} className="flex items-center text-xs text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full mr-1.5" style={{ backgroundColor: item.color }} />
                  {item.name} ({item.value})
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Blockchain Transactions */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle>Recent Avalanche Audit Ledger Transactions</CardTitle>
            <CardDescription>
              Smart contract invocations emitted from `SehatChainRegistry.sol`.
            </CardDescription>
          </div>
          <span className="px-2.5 py-1 rounded bg-slate-100 text-xs font-mono text-slate-700">
            ChainId: 43113
          </span>
        </CardHeader>
        <CardContent>
          <TxTimeline
            entries={summary.recent_transactions.map((tx) => ({
              method: tx.method,
              tx_hash: tx.tx_hash,
              status: (tx.status as "PENDING" | "CONFIRMED" | "FAILED") || "CONFIRMED",
              timestamp: tx.created_at,
              block_number: tx.block_number,
              details: `Method ${tx.method} executed with verified signature.`,
            }))}
          />
        </CardContent>
      </Card>
    </div>
  );
}
