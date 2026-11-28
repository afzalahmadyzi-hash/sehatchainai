"use client";

import * as React from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { getClaimById, verifyClaimOnChain, tamperClaimDb } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { StatusBadge } from "@/components/ui/Badge";
import { formatPKR, truncateHex } from "@/lib/utils";
import {
  ShieldCheck,
  ShieldAlert,
  Search,
  CheckCircle2,
  XCircle,
  Blocks,
  ArrowRight,
  Fingerprint,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";

function VerifyContent() {
  const searchParams = useSearchParams();
  const toast = useToast();
  const initialRef = searchParams.get("ref") || "SC-2026-000101";

  const [claimRefInput, setClaimRefInput] = React.useState(initialRef);
  const [activeRef, setActiveRef] = React.useState(initialRef);

  const {
    data: claim,
    isLoading: claimLoading,
    error: claimError,
    refetch: refetchClaim,
  } = useQuery({
    queryKey: ["public-claim-detail", activeRef],
    queryFn: () => getClaimById(activeRef),
    enabled: !!activeRef,
    retry: false,
  });

  const {
    data: verifyResult,
    isLoading: verifyLoading,
    refetch: refetchVerify,
  } = useQuery({
    queryKey: ["public-claim-verify", claim?.claim_id],
    queryFn: () => verifyClaimOnChain(claim!.claim_id),
    enabled: !!claim?.claim_id,
  });

  // Demo Tamper Simulation Mutation
  const tamperMutation = useMutation({
    mutationFn: (newAmount: number) => tamperClaimDb(claim!.claim_id, newAmount),
    onSuccess: (updatedClaim) => {
      refetchClaim();
      refetchVerify();
      toast.warning(
        "Off-Chain Database Tampered!",
        `Claim amount in SQLite modified to ${formatPKR(updatedClaim.claim_amount_pkr)}. On-chain fingerprint was NOT changed.`
      );
    },
    onError: (err: { message?: string }) => {
      toast.error("Tamper Simulation Failed", err.message || "Could not tamper claim.");
    },
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (claimRefInput.trim()) {
      setActiveRef(claimRefInput.trim());
    }
  };

  const handleSimulateTamper = () => {
    if (!claim) return;
    const current = claim.claim_amount_pkr;
    const inflated = current + 75000;
    tamperMutation.mutate(inflated);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-slate-900 text-white shadow-lg mb-2">
          <Fingerprint className="w-6 h-6 text-emerald-400" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
          Public Claim Cryptographic Verifier
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 max-w-xl mx-auto">
          Verify the immutable integrity of any Sehat Card healthcare claim directly against the Avalanche C-Chain smart contract. No login required.
        </p>
      </div>

      {/* Query Bar */}
      <Card className="shadow-md">
        <CardContent className="p-6">
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <Input
                label="Enter Claim Reference Number or UUID"
                placeholder="e.g. SC-2026-000101 or c4b12345-..."
                value={claimRefInput}
                onChange={(e) => setClaimRefInput(e.target.value)}
                required
              />
            </div>
            <div className="sm:self-center sm:pt-1">
              <Button type="submit" size="md" className="w-full sm:w-auto mt-2 sm:mt-0">
                <Search className="w-4 h-4 mr-1.5" />
                Verify Integrity Proof
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Verification Results */}
      {claimLoading ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto mb-2" />
          <p className="text-xs text-slate-500">Querying Avalanche Fuji C-Chain smart contract...</p>
        </div>
      ) : claimError ? (
        <div className="p-6 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs">
          <p className="font-bold">Claim Reference Not Found</p>
          <p className="mt-1">
            No record matching <span className="font-mono">{activeRef}</span> exists on the Avalanche registry.
          </p>
        </div>
      ) : claim && verifyResult ? (
        <div className="space-y-6">
          {/* Integrity Verdict Banner */}
          <div
            className={`p-6 rounded-2xl border shadow-lg transition-all ${
              verifyResult.fingerprint_match
                ? "bg-emerald-50/80 border-emerald-300 text-emerald-950"
                : "bg-rose-50 border-rose-300 text-rose-950"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-md ${
                    verifyResult.fingerprint_match
                      ? "bg-emerald-600 text-white"
                      : "bg-rose-600 text-white"
                  }`}
                >
                  {verifyResult.fingerprint_match ? (
                    <CheckCircle2 className="w-8 h-8" />
                  ) : (
                    <XCircle className="w-8 h-8" />
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold uppercase tracking-widest text-slate-500">
                      Avalanche Consensus Verification
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-white/80 border">
                      Fuji 43113
                    </span>
                  </div>

                  <h2 className="text-2xl font-black tracking-tight mt-0.5">
                    {verifyResult.fingerprint_match
                      ? "VERIFIED: Cryptographic Integrity Intact"
                      : "MISMATCH: TAMPER EVIDENCE DETECTED!"}
                  </h2>

                  <p className="text-xs mt-1 leading-relaxed opacity-90 max-w-xl">
                    {verifyResult.fingerprint_match
                      ? "The canonical SHA-256 fingerprint computed from the current claim record matches the immutable on-chain digest anchored in `SehatChainRegistry.sol`. No retroactive modification detected."
                      : "CRITICAL ALERT: The computed canonical SHA-256 hash does NOT match the on-chain fingerprint anchored in contract storage. This proves off-chain database modification without consensus!"}
                  </p>
                </div>
              </div>

              <div className="flex sm:flex-col items-end gap-2">
                <StatusBadge status={claim.status} />
                <span className="text-xs font-mono text-slate-500">
                  {claim.admit_date} → {claim.discharge_date}
                </span>
              </div>
            </div>

            {/* Fingerprint Comparison Table */}
            <div className="mt-6 pt-5 border-t border-slate-200/80 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
              <div className="p-3.5 rounded-xl bg-white/90 border border-slate-200 space-y-1">
                <div className="flex justify-between items-center text-slate-500 text-[11px]">
                  <span>On-Chain Stored Fingerprint:</span>
                  <span className="text-emerald-700 font-bold">Avalanche Storage</span>
                </div>
                <p className="font-bold text-slate-900 break-all text-[11px]">
                  {verifyResult.stored_fingerprint}
                </p>
              </div>

              <div
                className={`p-3.5 rounded-xl border space-y-1 ${
                  verifyResult.fingerprint_match
                    ? "bg-white/90 border-slate-200"
                    : "bg-rose-100/80 border-rose-300"
                }`}
              >
                <div className="flex justify-between items-center text-slate-500 text-[11px]">
                  <span>Computed Off-Chain Fingerprint:</span>
                  <span
                    className={`font-bold ${
                      verifyResult.fingerprint_match ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {verifyResult.fingerprint_match ? "Match" : "DIFFERENT"}
                  </span>
                </div>
                <p
                  className={`font-bold break-all text-[11px] ${
                    verifyResult.fingerprint_match ? "text-slate-900" : "text-rose-950 font-black"
                  }`}
                >
                  {verifyResult.computed_fingerprint}
                </p>
              </div>
            </div>
          </div>

          {/* Claim Metadata & Demo Sandbox */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card className="md:col-span-2 shadow-sm">
              <CardHeader className="pb-3">
                <CardTitle>Verified Public Parameters</CardTitle>
                <CardDescription>
                  Permitted non-PII fields validated by smart contract consensus.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-slate-500 block">Package Code</span>
                    <span className="font-bold text-slate-900 text-sm">Package {claim.package_code}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Diagnosis (ICD-10)</span>
                    <span className="font-mono font-bold text-slate-900 text-sm">{claim.diagnosis_code}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Billed Amount</span>
                    <span className="font-mono font-black text-slate-900 text-sm">
                      {formatPKR(claim.claim_amount_pkr)}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 font-mono text-[11px] space-y-1 text-slate-600">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Patient Mask Ref:</span>
                    <span className="text-slate-800">{truncateHex(claim.patient_ref, 10, 8)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Document Hash:</span>
                    <span className="text-slate-800">{truncateHex(claim.document_hash, 10, 8)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Step 6 Demo Sandbox Panel */}
            <Card className="border-amber-200 bg-amber-50/30 shadow-sm flex flex-col justify-between">
              <div>
                <CardHeader className="pb-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 uppercase tracking-wider font-mono">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span>Demo Journey Step 6</span>
                  </div>
                  <CardTitle className="text-base text-amber-950 mt-1">
                    Test Tamper Evidence
                  </CardTitle>
                  <CardDescription className="text-amber-800/80">
                    Simulate a fraudulent database modification (e.g. rogue administrator inflating claim amount in SQLite).
                  </CardDescription>
                </CardHeader>
                <CardContent className="text-xs text-slate-700 space-y-2">
                  <p>
                    Clicking below will inject <span className="font-bold">+PKR 75,000</span> into the database record without updating the on-chain fingerprint.
                  </p>
                </CardContent>
              </div>

              <div className="p-5 pt-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSimulateTamper}
                  isLoading={tamperMutation.isPending}
                  className="w-full border-amber-300 text-amber-900 bg-amber-100/60 hover:bg-amber-200/80 font-bold text-xs"
                >
                  Simulate DB Tampering (+PKR 75k)
                </Button>
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function PublicVerifyPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[300px]">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
        </div>
      }
    >
      <VerifyContent />
    </React.Suspense>
  );
}
