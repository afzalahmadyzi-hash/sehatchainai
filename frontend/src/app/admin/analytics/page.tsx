"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getDashboardSummary } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { StatCardSkeleton } from "@/components/ui/Skeleton";
import { formatPKR } from "@/lib/utils";
import { BarChart3, ShieldAlert, Coins, TrendingUp } from "lucide-react";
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
  LineChart,
  Line,
} from "recharts";

export default function AdminAnalyticsPage() {
  const { data: summary, isLoading } = useQuery({
    queryKey: ["admin-analytics-summary"],
    queryFn: getDashboardSummary,
  });

  if (isLoading || !summary) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
        <StatCardSkeleton />
      </div>
    );
  }

  const pkrByStatusData = [
    { name: "Under Review", pkr: summary.pkr_under_review ?? 0, fill: "#f59e0b" },
    { name: "Escalated", pkr: summary.pkr_escalated ?? 0, fill: "#a855f7" },
    { name: "Approved", pkr: summary.pkr_approved ?? summary.approved_amount_pkr, fill: "#10b981" },
    { name: "Rejected", pkr: summary.pkr_rejected ?? 0, fill: "#ef4444" },
  ];

  const riskMixData = [
    { name: "Low", value: summary.low_risk_count, color: "#10b981" },
    { name: "Medium", value: summary.medium_risk_count, color: "#f59e0b" },
    { name: "High", value: summary.high_risk_count, color: "#f97316" },
    { name: "Critical", value: summary.critical_risk_count, color: "#ef4444" },
  ];

  const topHospitals = summary.top_5_risky_hospitals || [];
  const dailySeries = summary.daily_series || [];

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-slate-200">
        <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 uppercase tracking-wider font-mono">
          <BarChart3 className="w-4 h-4" />
          <span>Provincial Fraud & Financial Analytics</span>
        </div>
        <h1 className="text-2xl font-black text-slate-900 mt-1">Admin Analytics Console</h1>
        <p className="mt-2 inline-block px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700">
          <span className="font-bold">ML role and limits:</span> US-trained prior, indicative only, max 30 pts, rules drive detection.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 font-semibold">PKR Under Review</p>
            <p className="text-xl font-black text-amber-700 mt-1">
              {formatPKR(summary.pkr_under_review ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 font-semibold">PKR Escalated</p>
            <p className="text-xl font-black text-purple-700 mt-1">
              {formatPKR(summary.pkr_escalated ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 font-semibold">PKR Approved</p>
            <p className="text-xl font-black text-emerald-700 mt-1">
              {formatPKR(summary.pkr_approved ?? summary.approved_amount_pkr)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500 font-semibold">PKR Rejected (Saved)</p>
            <p className="text-xl font-black text-rose-700 mt-1">
              {formatPKR(summary.pkr_rejected ?? 0)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Coins className="w-4 h-4 text-emerald-600" />
              PKR Exposure by Status
            </CardTitle>
            <CardDescription>Live reimbursement volume across lifecycle buckets</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pkrByStatusData}>
                <XAxis dataKey="name" fontSize={12} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Bar dataKey="pkr" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              Risk Level Mix
            </CardTitle>
            <CardDescription>Distribution of AI risk scores (LOW/MED/HIGH/CRIT)</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={riskMixData} dataKey="value" nameKey="name" outerRadius={80} label>
                  {riskMixData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              Claims Over Time
            </CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailySeries}>
                <XAxis dataKey="date" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Line type="monotone" dataKey="count" stroke="#2563eb" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top 5 Risky Hospitals</CardTitle>
            <CardDescription>Ranked by average AI risk score</CardDescription>
          </CardHeader>
          <CardContent>
            {topHospitals.length === 0 ? (
              <p className="text-sm text-slate-500">No hospital risk data yet.</p>
            ) : (
              <div className="space-y-3">
                {topHospitals.map((h) => (
                  <div
                    key={h.hospital_id}
                    className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">{h.name}</p>
                      <p className="text-xs text-slate-500">
                        {h.claim_count} claims • {formatPKR(h.total_pkr)}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                      Avg Risk: {h.avg_risk_score}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
