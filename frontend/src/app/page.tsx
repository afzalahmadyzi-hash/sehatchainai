"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getDashboardSummary } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatCardSkeleton } from "@/components/ui/Skeleton";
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
  CheckCircle2,
  Fingerprint,
  UserCheck,
  Compass,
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

export default function HomePage() {
  const { data: summary, isLoading, error } = useQuery({
    queryKey: ["dashboard-summary"],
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

  if (error || !summary) {
    return (
      <div className="p-8 text-center bg-white rounded-xl border border-slate-200">
        <p className="text-sm font-semibold text-slate-800">Unable to load dashboard data.</p>
        <p className="text-xs text-slate-500 mt-1">Make sure the mock store is initialized.</p>
      </div>
    );
  }

  const statusData = [
    { name: "Submitted", count: summary.submitted_claims, fill: "#3b82f6" },
    { name: "Review", count: summary.under_review_claims, fill: "#f59e0b" },
    { name: "Escalated", count: summary.escalated_claims, fill: "#a855f7" },
    { name: "Approved", count: summary.approved_claims, fill: "#10b981" },
    { name: "Rejected", count: summary.rejected_claims, fill: "#ef4444" },
  ];

  const riskData = [
    { name: "Low Risk", value: summary.low_risk_count, color: "#10b981" },
    { name: "Medium Risk", value: summary.medium_risk_count, color: "#f59e0b" },
    { name: "High Risk", value: summary.high_risk_count, color: "#f97316" },
    { name: "Critical Risk", value: summary.critical_risk_count, color: "#ef4444" },
  ];

  const demoSteps = [
    { step: 1, title: "Clean Claim Submission", desc: "Hospital registers legitimate claim within ceiling cap", href: "/hospital/claims/new", role: "HOSPITAL" },
    { step: 2, title: "Rate Ceiling Revert", desc: "Contract registerClaim() blocks billing above package ceiling", href: "/hospital/claims/new", role: "HOSPITAL" },
    { step: 3, title: "AI Anomaly Escalation", desc: "LangGraph scores risk >= 80 and auto-escalates to senior queue", href: "/auditor", role: "AUDITOR" },
    { step: 4, title: "Beneficiary SMS Dispute", desc: "Patient denies phantom admission, triggering on-chain escalation", href: "/patient", role: "PATIENT" },
    { step: 5, title: "Auditor Decisions", desc: "Human auditor approves/rejects with reason hash committed to EVM", href: "/auditor", role: "AUDITOR" },
    { step: 6, title: "Tamper MISMATCH Proof", desc: "Simulate DB tampering to prove cryptographic SHA-256 mismatch", href: "/verify", role: "PUBLIC" },
    { step: 7, title: "Admin Provincial Governance", desc: "Real-time oversight of empanelled facilities and audit ledger", href: "/admin", role: "ADMIN" },
  ];

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-950 to-slate-950 rounded-2xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 max-w-3xl">
          <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 text-emerald-300 text-xs font-semibold mb-3 backdrop-blur border border-white/10">
            <Blocks className="w-3.5 h-3.5 mr-1.5" />
            Avalanche Fuji C-Chain (ChainID 43113)
          </div>
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
            Khyber Pakhtunkhwa Sehat Card AI Audit Network
          </h1>
          <p className="mt-2 text-emerald-100/90 text-sm sm:text-base leading-relaxed">
            Eliminating phantom billing, unauthorized upcoding, and retrospective claim tampering.
            Every claim is cryptographically fingerprinted on Avalanche, audited by AI agents, and
            decided exclusively by certified human auditors. Zero PII on-chain.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/hospital/claims/new">
              <Button size="md" className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold shadow-md">
                <Building2 className="w-4 h-4 mr-1.5" />
                Submit Claim (Hospital)
              </Button>
            </Link>

            <Link href="/auditor">
              <Button size="md" variant="secondary" className="bg-purple-600 hover:bg-purple-500 text-white font-bold border-transparent">
                <ShieldAlert className="w-4 h-4 mr-1.5" />
                Auditor Queue ({summary.escalated_claims} Escalated)
              </Button>
            </Link>

            <Link href="/verify">
              <Button size="md" variant="outline" className="border-white/30 text-white hover:bg-white/10 backdrop-blur">
                <Fingerprint className="w-4 h-4 mr-1.5" />
                Public Verifier
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <span>Total Claims Billed</span>
              <FileText className="w-4 h-4 text-blue-500" />
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-slate-900">{summary.total_claims}</span>
              <p className="text-xs text-slate-500 mt-1 font-mono">
                {formatPKR(summary.total_amount_pkr)}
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
                {summary.critical_risk_count} critical risk flagged by AI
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
              <span>Approved Claims</span>
              <Coins className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-emerald-700">{summary.approved_claims}</span>
              <p className="text-xs text-emerald-600 mt-1 font-mono font-medium">
                {formatPKR(summary.approved_amount_pkr)} disbursed
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 7-Step Hackathon Demo Journey Roadmap */}
      <Card className="border-emerald-200 bg-emerald-50/20 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 uppercase tracking-wider font-mono">
            <Compass className="w-4 h-4 text-emerald-600" />
            <span>Hackathon Evaluation Guide</span>
          </div>
          <CardTitle className="text-lg">The 7-Step SehatChain AI Demo Journey</CardTitle>
          <CardDescription>
            Follow this end-to-end journey to verify every architectural requirement and smart contract constraint.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {demoSteps.map((s) => (
              <Link
                key={s.step}
                href={s.href}
                className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-500 hover:shadow-md transition text-xs flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-[11px]">
                      {s.step}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold">
                      {s.role}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 group-hover:text-emerald-700 transition">
                    {s.title}
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    {s.desc}
                  </p>
                </div>
                <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-1 mt-3 group-hover:underline">
                  <span>Open step</span>
                  <ArrowUpRight className="w-3 h-3" />
                </span>
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Visual Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Claim Status Pipeline (0–5)</CardTitle>
            <CardDescription>
              FSM state machine transitions enforced by Solidity.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusData}>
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
            <CardTitle>AI Fraud Risk Distribution</CardTitle>
            <CardDescription>
              Claims grouped by fraud score thresholds (Low, Medium, High, Critical).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-56 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={riskData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {riskData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex justify-center space-x-4 mt-2">
              {riskData.map((item) => (
                <div key={item.name} className="flex items-center text-xs text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full mr-1.5" style={{ backgroundColor: item.color }} />
                  {item.name} ({item.value})
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
