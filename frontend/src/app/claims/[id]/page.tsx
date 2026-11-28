"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getClaimById, getClaimBlockchainInfo, verifyClaimOnChain } from "@/lib/api";
import { useAuth } from "@/lib/auth/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBadge, RiskBadge } from "@/components/ui/Badge";
import { TxTimeline, TimelineEntry } from "@/components/claims/TxTimeline";
import { formatPKR, truncateHex } from "@/lib/utils";
import Link from "next/link";
import {
  ArrowLeft,
  Blocks,
  ShieldCheck,
  CheckCircle2,
  FileText,
  UserCheck,
  ExternalLink,
  ShieldAlert,
} from "lucide-react";

export default function ClaimDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuth();
  const claimId = params.id as string;

  const { data: claim, isLoading: claimLoading } = useQuery({
    queryKey: ["claim", claimId],
    queryFn: () => getClaimById(claimId),
  });

  const { data: verifyResult, isLoading: verifyLoading } = useQuery({
    queryKey: ["claim-verify-integrity", claimId],
    queryFn: () => verifyClaimOnChain(claimId),
    enabled: !!claim,
  });

  const { data: blockchainInfo } = useQuery({
    queryKey: ["claim-blockchain", claimId],
    queryFn: () => getClaimBlockchainInfo(claimId),
    enabled: !!claim,
  });

  if (claimLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600" />
      </div>
    );
  }

  if (!claim) {
    return (
      <div className="p-8 text-center bg-white rounded-xl border border-slate-200">
        <p className="text-sm font-semibold text-slate-800">Claim not found.</p>
        <Button variant="outline" size="sm" onClick={() => router.back()} className="mt-4">
          <ArrowLeft className="w-4 h-4 mr-1.5" /> Go Back
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.back()}
            className="flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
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
              UUID: <span className="font-mono">{claim.claim_id}</span>
            </p>
          </div>
        </div>

        {user?.role === "AUDITOR" && (
          <Link href={`/auditor/claims/${claim.claim_id}`}>
            <Button size="sm" className="bg-purple-700 hover:bg-purple-800 text-white flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              <span>Open Auditor Investigation →</span>
            </Button>
          </Link>
        )}
      </div>

      {/* Cryptographic Integrity Banner */}
      <div
        className={`p-4 rounded-xl border flex items-center justify-between gap-4 ${
          verifyResult?.fingerprint_match
            ? "bg-emerald-50 border-emerald-200 text-emerald-900"
            : "bg-rose-50 border-rose-200 text-rose-900"
        }`}
      >
        <div className="flex items-center gap-3">
          {verifyResult?.fingerprint_match ? (
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center flex-shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center flex-shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
          )}

          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm">
                {verifyResult?.fingerprint_match
                  ? "Cryptographic Fingerprint MATCH — Tamper-Evident"
                  : "TAMPER DETECTED: Fingerprint Mismatch!"}
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-white/80 border">
                Avalanche Fuji C-Chain
              </span>
            </div>
            <p className="text-xs mt-0.5 opacity-90">
              {verifyResult?.fingerprint_match
                ? "The off-chain claim metadata matches the canonical SHA-256 fingerprint registered in the smart contract storage."
                : "The current claim amount or fields have been altered in the database without on-chain consensus. Tamper detected!"}
            </p>
          </div>
        </div>

        <Link
          href={`/verify?ref=${claim.claim_ref}`}
          className="text-xs font-semibold underline underline-offset-4 flex-shrink-0"
        >
          Verify Proof →
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Claim Data */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Claim Particulars</CardTitle>
              <CardDescription>
                Billed procedure information and timing.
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
                  <span className="text-slate-500 block">Claim Amount</span>
                  <span className="font-mono font-black text-slate-900 text-sm">
                    {formatPKR(claim.claim_amount_pkr)}
                  </span>
                </div>
              </div>

              {/* Hashes & Pseudonyms */}
              <div className="mt-5 pt-4 border-t border-slate-100 space-y-2 text-xs font-mono">
                <div className="flex flex-col sm:flex-row sm:justify-between text-slate-600">
                  <span className="text-slate-400">On-Chain Fingerprint:</span>
                  <span className="text-slate-900 font-bold break-all">{claim.fingerprint}</span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between text-slate-600">
                  <span className="text-slate-400">Document Hash (SHA-256):</span>
                  <span className="text-slate-800 break-all">{claim.document_hash}</span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between text-slate-600">
                  <span className="text-slate-400">Patient Ref (HMAC-SHA256):</span>
                  <span className="text-slate-800 break-all">{claim.patient_ref}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Procedure Notes (Off-Chain) */}
          {claim.procedure_details && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Clinical Operative Details (Off-Chain)</CardTitle>
                <CardDescription>
                  Stored strictly in hospital record storage; excluded from on-chain transactions.
                </CardDescription>
              </CardHeader>
              <CardContent className="text-xs text-slate-700 leading-relaxed bg-slate-50 rounded-lg p-4 border border-slate-200">
                {claim.procedure_details}
              </CardContent>
            </Card>
          )}

          {/* Event Timeline */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>On-Chain Lifecycle Timeline</CardTitle>
              <CardDescription>
                Events committed to the SehatChainRegistry contract.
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
                      details: "Claim registered on Avalanche Fuji.",
                    },
                  ]
                }
              />
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Meta & Verification Status */}
        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Verification State</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <span className="text-slate-500">Beneficiary Confirmation:</span>
                {claim.patient_confirmed === true ? (
                  <span className="font-bold text-emerald-700">✓ Confirmed</span>
                ) : claim.patient_confirmed === false ? (
                  <span className="font-bold text-rose-700">✗ Disputed</span>
                ) : (
                  <span className="text-slate-400 italic">Pending response</span>
                )}
              </div>

              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <span className="text-slate-500">AI Fraud Risk Score:</span>
                <span className="font-bold text-slate-900 font-mono">
                  {claim.risk_score} / 100 ({claim.risk_level})
                </span>
              </div>

              <div className="flex justify-between items-center py-2 border-b border-slate-100">
                <span className="text-slate-500">Contract State:</span>
                <span className="font-mono font-bold text-slate-900">{claim.status}</span>
              </div>

              <div className="pt-2">
                <Link href={`/verify?ref=${claim.claim_ref}`} className="w-full block">
                  <Button variant="outline" size="sm" className="w-full text-xs">
                    Inspect Public Fingerprint Proof
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
