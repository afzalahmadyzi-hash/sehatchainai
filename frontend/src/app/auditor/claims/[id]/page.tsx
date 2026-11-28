"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useMutation } from "@tanstack/react-query";
import { getClaimById, getClaimAnalysis, recordAuditorDecision, getClaimBlockchainInfo } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { StatusBadge, RiskBadge } from "@/components/ui/Badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/Tabs";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/Dialog";
import { RiskGauge } from "@/components/claims/RiskGauge";
import { TxTimeline, TimelineEntry } from "@/components/claims/TxTimeline";
import { formatPKR, truncateHex } from "@/lib/utils";
import { ClaimStatusCode, ClaimStatus } from "../../../../../types/contract";
import {
  ShieldAlert,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Building2,
  Calendar,
  Lock,
  Blocks,
  FileText,
  UserCheck,
} from "lucide-react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

const decisionSchema = z.object({
  decision: z.coerce.number().refine((val) => [3, 4, 5].includes(val), {
    message: "Select an official decision (Approved, Rejected, or Escalated)",
  }),
  reason_text: z
    .string()
    .min(20, "Auditor rationale must be at least 20 characters explaining clinical/evidence basis"),
});

type DecisionFormData = z.infer<typeof decisionSchema>;

export default function AuditorInvestigationPage() {
  const params = useParams();
  const router = useRouter();
  const toast = useToast();
  const claimId = params.id as string;

  const [confirmModalOpen, setConfirmModalOpen] = React.useState(false);
  const [pendingDecision, setPendingDecision] = React.useState<DecisionFormData | null>(null);

  const { data: claim, isLoading: claimLoading, refetch: refetchClaim } = useQuery({
    queryKey: ["claim", claimId],
    queryFn: () => getClaimById(claimId),
  });

  const { data: analysis, isLoading: analysisLoading } = useQuery({
    queryKey: ["claim-analysis", claimId],
    queryFn: () => getClaimAnalysis(claimId),
  });

  const [pollStart] = React.useState(() => Date.now());
  const { data: blockchainInfo } = useQuery({
    queryKey: ["claim-blockchain", claimId],
    queryFn: () => getClaimBlockchainInfo(claimId),
    refetchInterval: (query) => {
      if (Date.now() - pollStart > 90_000) return false;
      const entries = (query.state.data?.history || []) as Array<{ status?: string }>;
      const hasPending = entries.some((e) => e.status === "PENDING");
      return hasPending ? 3000 : false;
    },
  });

  const isTerminal =
    claim?.status === ClaimStatusCode.APPROVED || claim?.status === ClaimStatusCode.REJECTED;

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<DecisionFormData>({
    resolver: zodResolver(decisionSchema),
    defaultValues: {
      decision: 3,
      reason_text: "",
    },
  });

  const selectedDecision = watch("decision");

  const decisionMutation = useMutation({
    mutationFn: (data: DecisionFormData) =>
      recordAuditorDecision(claimId, data.decision as ClaimStatus, data.reason_text),
    onSuccess: (res) => {
      setConfirmModalOpen(false);
      refetchClaim();
      toast.success(
        "Decision Committed on Avalanche",
        `Claim ${claim?.claim_ref} updated to ${
          res.decision === ClaimStatusCode.APPROVED
            ? "APPROVED"
            : res.decision === ClaimStatusCode.REJECTED
            ? "REJECTED"
            : "ESCALATED"
        } with reason hash logged to EVM.`
      );
    },
    onError: (err: { message?: string }) => {
      setConfirmModalOpen(false);
      toast.error("Decision Reverted", err.message || "Failed to commit decision.");
    },
  });

  const onPreSubmit = (data: DecisionFormData) => {
    setPendingDecision(data);
    setConfirmModalOpen(true);
  };

  const onConfirmDecision = () => {
    if (pendingDecision) {
      decisionMutation.mutate(pendingDecision);
    }
  };

  if (claimLoading || analysisLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-600" />
      </div>
    );
  }

  if (!claim) {
    return (
      <div className="p-8 text-center bg-white rounded-xl border border-slate-200">
        <p className="text-sm font-semibold text-slate-800">Claim not found.</p>
        <Button variant="outline" size="sm" onClick={() => router.push("/auditor")} className="mt-4">
          <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to Queue
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Back button and Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push("/auditor")}
            className="flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Auditor Queue</span>
          </Button>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black text-slate-900 tracking-tight font-mono">
                {claim.claim_ref}
              </h1>
              <StatusBadge status={claim.status} />
              <RiskBadge level={claim.risk_level} score={claim.risk_score} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Claim UUID: <span className="font-mono">{claim.claim_id}</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono bg-slate-100 px-3 py-1.5 rounded-lg text-slate-700">
          <Blocks className="w-3.5 h-3.5 text-emerald-600" />
          <span>Fuji C-Chain 43113</span>
        </div>
      </div>

      {/* Main Grid: Evidence & Analysis on Left; Decision Form on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Forensic Findings, Summaries & On-Chain Timeline */}
        <div className="lg:col-span-2 space-y-6">
          {/* Claim Summary Card */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Claim Admission Profile</CardTitle>
              <CardDescription>
                Billed clinical metadata anchored on Avalanche C-Chain.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <span className="text-slate-500 block">Procedure Package</span>
                  <span className="font-bold text-slate-900 text-sm">Package {claim.package_code}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Diagnosis (ICD-10)</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">{claim.diagnosis_code}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Duration of Stay</span>
                  <span className="font-semibold text-slate-800">
                    {claim.admit_date} → {claim.discharge_date}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Claimed Amount</span>
                  <span className="font-mono font-black text-slate-900 text-sm">
                    {formatPKR(claim.claim_amount_pkr)}
                  </span>
                </div>
              </div>

              {/* Patient Verification Status */}
              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-slate-400" />
                  Beneficiary SMS Verification:
                </span>
                {claim.patient_confirmed === true ? (
                  <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    ✓ Patient Confirmed Admission
                  </span>
                ) : claim.patient_confirmed === false ? (
                  <span className="font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    PATIENT DISPUTED TREATMENT VIA SMS
                  </span>
                ) : (
                  <span className="text-slate-400 italic">No SMS response recorded yet</span>
                )}
              </div>
            </CardContent>
          </Card>

          {/* AI Risk & Findings Panel */}
          <Card className="border-slate-200">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle>AI Fraud Risk Assessment</CardTitle>
                <CardDescription>
                  Multi-signal anomaly detection evaluating statistical, billing, and clinical patterns.
                </CardDescription>
              </div>
              <span className="text-[11px] font-mono text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                Model: LangGraph + XGBoost
              </span>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex flex-col sm:flex-row items-center gap-6 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <RiskGauge score={claim.risk_score} level={claim.risk_level} size={150} />

                <div className="flex-1 space-y-2 text-xs">
                  <h4 className="font-bold text-slate-900 text-sm">Risk Breakdown & Scoring Weight</h4>
                  <p className="text-slate-600 leading-relaxed">
                    Composite score of <span className="font-bold text-slate-900">{claim.risk_score}/100</span>{" "}
                    indicates <span className="font-bold">{claim.risk_level} RISK</span>. Scores $\ge$ 80 automatically trigger on-chain escalation to prevent unauthorized provincial disbursement.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1 font-mono text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      Flags: {analysis?.flags.length || 0}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white border border-slate-200">
                      Analysis v{analysis?.version || 1}
                    </span>
                  </div>
                </div>
              </div>

              {/* Anomaly Flags List */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 font-mono">
                  Triggered Forensic Flags ({analysis?.flags.length || 0})
                </h4>

                {analysis?.flags && analysis.flags.length > 0 ? (
                  analysis.flags.map((flag, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl border border-slate-200 bg-white shadow-sm space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-500" />
                          <span className="font-mono font-bold text-xs text-slate-900">
                            {flag.code}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                          Weight: +{flag.weight}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">{flag.description}</p>

                      {flag.evidence && (
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-600 space-y-1">
                          <span className="font-bold text-slate-700 block text-[10px] uppercase">
                            Evidence Parameters:
                          </span>
                          {Object.entries(flag.evidence).map(([k, v]) => (
                            <div key={k} className="flex justify-between">
                              <span className="text-slate-500">{k}:</span>
                              <span className="font-bold text-slate-800">{String(v)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400 italic">No anomaly flags triggered for this claim.</p>
                )}
              </div>

              {/* Multilingual Summaries (English & Urdu RTL) */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 font-mono">
                  Natural Language Audit Summaries
                </h4>

                <Tabs defaultValue="en">
                  <TabsList>
                    <TabsTrigger value="en">English (Auditor)</TabsTrigger>
                    <TabsTrigger value="ur">اردو (Urdu RTL)</TabsTrigger>
                    <TabsTrigger value="patient">Beneficiary Brief</TabsTrigger>
                  </TabsList>

                  <TabsContent value="en" className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs leading-relaxed text-slate-700">
                    {analysis?.auditor_summary || "Audit summary pending AI processing."}
                  </TabsContent>

                  <TabsContent
                    value="ur"
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm leading-relaxed text-slate-800 text-right font-urdu"
                    dir="rtl"
                  >
                    {analysis?.patient_summary_ur ||
                      "صحت کارڈ کلیم کا جائزہ: اس کلیم میں طریقہ کار کے تحت بل کی رقم اور مریض کی تصدیق کی جانچ کی گئی ہے۔"}
                  </TabsContent>

                  <TabsContent value="patient" className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs leading-relaxed text-slate-700">
                    {analysis?.patient_summary || "Plain language patient explanation."}
                  </TabsContent>
                </Tabs>
              </div>

              {/* Category Score Breakdown */}
              {analysis?.breakdown && (
                <div className="pt-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Category Score Breakdown (Max per Category)
                  </h4>
                  <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 mb-2">
                    <span className="font-semibold">ML role and limits:</span> US-trained prior, indicative only, max 30 pts, rules drive detection.
                  </p>
                  <div className="grid grid-cols-5 gap-2">
                    {(["hospital", "duplicate", "billing", "clinical", "pattern"] as const).map((cat) => (
                      <div key={cat} className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-center">
                        <p className="text-[10px] uppercase text-slate-500 font-semibold">{cat}</p>
                        <p className="text-sm font-black text-slate-900">
                          {Number((analysis.breakdown as Record<string, unknown>)[cat] ?? 0)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* LangGraph Node Execution Trace */}
              {analysis?.node_trace && analysis.node_trace.length > 0 && (
                <div className="pt-2">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    LangGraph Investigation Trace
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.node_trace.map((n, idx) => (
                      <span
                        key={idx}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border ${
                          n.status === "OK"
                            ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                            : "bg-rose-50 border-rose-200 text-rose-800"
                        }`}
                      >
                        {n.node} ({n.duration_ms}ms)
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Blockchain Audit Log Timeline */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Avalanche C-Chain Event Timeline</CardTitle>
              <CardDescription>
                Chronological audit logs emitted by smart contract events. No arrays stored in EVM state.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TxTimeline
                entries={
                  (blockchainInfo?.history as unknown as TimelineEntry[]) || [
                    {
                      method: "registerClaim",
                      status: "CONFIRMED",
                      timestamp: claim.created_at,
                      tx_hash: "0xMOCK_TX_" + claim.claim_id.slice(-8),
                      details: "Claim registered by hospital wallet with SHA-256 fingerprint.",
                    },
                  ]
                }
              />
            </CardContent>
          </Card>
        </div>

        {/* Right Col: Auditor Decision Form */}
        <div className="space-y-6">
          <Card className="sticky top-20 shadow-lg border-purple-200">
            <CardHeader className="bg-purple-50/50 border-b border-purple-100">
              <div className="flex items-center gap-2 text-xs font-semibold text-purple-700 uppercase tracking-wider font-mono">
                <ShieldAlert className="w-4 h-4" />
                <span>Auditor Action</span>
              </div>
              <CardTitle className="text-base text-purple-950 mt-1">
                Record Final Decision
              </CardTitle>
              <CardDescription className="text-purple-800/70">
                Decision code and reason hash will be committed to `recordDecision()` on Avalanche.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 space-y-4">
              {isTerminal ? (
                <div className="p-4 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Lock className="w-4 h-4" />
                    <span>Terminal State Reached</span>
                  </div>
                  <p>
                    This claim is permanently in status <span className="font-bold">{claim.status === ClaimStatusCode.APPROVED ? "APPROVED" : "REJECTED"}</span>. The smart contract strictly forbids modifying decided claims.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmit(onPreSubmit)} className="space-y-4">
                  {/* Decision Options */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-slate-700">
                      Select Regulatory Verdict <span className="text-rose-500">*</span>
                    </label>

                    <div className="space-y-2">
                      <label
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition ${
                          Number(selectedDecision) === ClaimStatusCode.APPROVED
                            ? "border-emerald-500 bg-emerald-50/60 ring-1 ring-emerald-500"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="radio"
                          value={ClaimStatusCode.APPROVED}
                          {...register("decision")}
                          className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-emerald-900 block">
                            Approve Claim (Status 3)
                          </span>
                          <span className="text-slate-500">
                            Clears claim for provincial reimbursement disbursement. Terminal state.
                          </span>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition ${
                          Number(selectedDecision) === ClaimStatusCode.REJECTED
                            ? "border-rose-500 bg-rose-50/60 ring-1 ring-rose-500"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="radio"
                          value={ClaimStatusCode.REJECTED}
                          {...register("decision")}
                          className="mt-0.5 text-rose-600 focus:ring-rose-500"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-rose-900 block">
                            Reject Claim (Status 4)
                          </span>
                          <span className="text-slate-500">
                            Rejection due to fraud, phantom patient, or policy breach. Terminal state.
                          </span>
                        </div>
                      </label>

                      <label
                        className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition ${
                          Number(selectedDecision) === ClaimStatusCode.ESCALATED
                            ? "border-purple-500 bg-purple-50/60 ring-1 ring-purple-500"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="radio"
                          value={ClaimStatusCode.ESCALATED}
                          {...register("decision")}
                          className="mt-0.5 text-purple-600 focus:ring-purple-500"
                        />
                        <div className="text-xs">
                          <span className="font-bold text-purple-900 block">
                            Escalate for Field Audit (Status 5)
                          </span>
                          <span className="text-slate-500">
                            Dispatches physical verification team to hospital facility.
                          </span>
                        </div>
                      </label>
                    </div>
                    {errors.decision && (
                      <p className="text-xs text-rose-600 font-medium">
                        {errors.decision.message}
                      </p>
                    )}
                  </div>

                  {/* Auditor Reason */}
                  <div>
                    <Textarea
                      label="Clinical / Regulatory Rationale (Min 20 characters)"
                      placeholder="Specify findings, verified surgical logs, or justification for decision..."
                      rows={4}
                      {...register("reason_text")}
                      error={errors.reason_text?.message}
                      required
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      Rationale will be hashed via SHA-256 (`claim_id|decision|reason_text`) and emitted in the on-chain event `DecisionRecorded`.
                    </p>
                  </div>

                  <Button
                    type="submit"
                    className="w-full bg-purple-700 hover:bg-purple-800 text-white font-semibold"
                    size="lg"
                  >
                    Submit Auditor Verdict →
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Confirmation Modal Dialog */}
      <Dialog open={confirmModalOpen} onOpenChange={setConfirmModalOpen}>
        <DialogHeader>
          <div className="w-12 h-12 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center mb-2">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <DialogTitle>Confirm Permanent Blockchain Decision</DialogTitle>
          <DialogDescription>
            You are about to submit an official regulatory decision on the Avalanche C-Chain for{" "}
            <span className="font-mono font-bold text-slate-900">{claim.claim_ref}</span>.
          </DialogDescription>
        </DialogHeader>

        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-2">
          <div className="flex justify-between">
            <span className="text-slate-500">Verdict:</span>
            <span className="font-bold text-slate-900">
              {pendingDecision?.decision === ClaimStatusCode.APPROVED
                ? "APPROVED (3)"
                : pendingDecision?.decision === ClaimStatusCode.REJECTED
                ? "REJECTED (4)"
                : "ESCALATED (5)"}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Target Terminal State:</span>
            <span className="font-bold text-slate-900">
              {pendingDecision?.decision === ClaimStatusCode.ESCALATED ? "No (In Progress)" : "YES (Permanent)"}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-200 text-slate-600">
            <span className="font-bold text-slate-700 block mb-1">Reason:</span>
            <p className="italic bg-white p-2 rounded border border-slate-200">
              &ldquo;{pendingDecision?.reason_text}&rdquo;
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => setConfirmModalOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={onConfirmDecision}
            isLoading={decisionMutation.isPending}
            className="bg-purple-700 hover:bg-purple-800 text-white"
          >
            Confirm & Broadcast Transaction
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
