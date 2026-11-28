"use client";

import * as React from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { verifyPatientCnic, submitPatientResponse, submitPatientComplaint } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { StatusBadge } from "@/components/ui/Badge";
import { formatPKR } from "@/lib/utils";
import {
  UserCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Building2,
  Calendar,
  Coins,
  ShieldAlert,
  Send,
  HelpCircle,
} from "lucide-react";

export default function PatientPortalPage() {
  const toast = useToast();
  const [cnicInput, setCnicInput] = React.useState("1730100000011");
  const [hasSearched, setHasSearched] = React.useState(false);
  const [complaintClaimId, setComplaintClaimId] = React.useState<string | null>(null);
  const [complaintType, setComplaintType] = React.useState("TREATMENT_DENIAL");
  const [complaintDetails, setComplaintDetails] = React.useState("");

  const {
    data: patientClaims,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["patient-claims", cnicInput],
    queryFn: () => verifyPatientCnic(cnicInput),
    enabled: hasSearched && cnicInput.length >= 13,
  });

  const responseMutation = useMutation({
    mutationFn: ({ claimId, confirmed }: { claimId: string; confirmed: boolean }) =>
      submitPatientResponse(claimId, confirmed),
    onSuccess: (data) => {
      refetch();
      if (data.confirmed) {
        toast.success(
          "Treatment Confirmed",
          "Thank you for confirming your healthcare admission. Logged to SehatCard audit."
        );
      } else {
        toast.warning(
          "Dispute Logged — Claim Escalated",
          "Your dispute has been transmitted via relayer to the Avalanche contract. Claim status moved to ESCALATED."
        );
      }
    },
    onError: (err: { message?: string }) => {
      toast.error("Verification Failed", err.message || "Failed to submit response.");
    },
  });

  const complaintMutation = useMutation({
    mutationFn: () =>
      submitPatientComplaint(complaintClaimId!, complaintType, complaintDetails),
    onSuccess: () => {
      setComplaintClaimId(null);
      setComplaintDetails("");
      toast.success(
        "Official Complaint Lodged",
        "Your grievance has been submitted to KP Health Care Commission and referenced in the claim audit log."
      );
    },
    onError: (err: { message?: string }) => {
      toast.error("Submission Failed", err.message || "Could not log complaint.");
    },
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (cnicInput.length < 13) {
      toast.error("Invalid CNIC", "Please enter your 13-digit CNIC number without dashes.");
      return;
    }
    setHasSearched(true);
    refetch();
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-100 text-emerald-700 shadow-sm mb-2">
          <UserCheck className="w-6 h-6" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
          Sehat Card Beneficiary Verification
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 max-w-xl mx-auto">
          Verify treatments and procedures billed to your family Sehat Card quota.
          If you did not receive a billed treatment, dispute it below to freeze payment immediately on Avalanche.
        </p>
      </div>

      {/* CNIC Lookup Card */}
      <Card className="shadow-md">
        <CardContent className="p-6">
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <Input
                label="Enter Beneficiary National ID Card (CNIC)"
                placeholder="1730100000011 (13 digits without dashes)"
                value={cnicInput}
                onChange={(e) => setCnicInput(e.target.value.replace(/\D/g, ""))}
                maxLength={13}
                helperText="Protected: CNIC is never stored on blockchain; hashed to pseudonymous HMAC-SHA256."
                required
              />
            </div>
            <div className="sm:self-center sm:pt-1">
              <Button type="submit" size="md" className="w-full sm:w-auto mt-2 sm:mt-0">
                Check Sehat Card Claims
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Claims Results */}
      {hasSearched && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Claims Billed Under Your Sehat Card
            </h2>
            <span className="text-xs text-slate-500 font-mono">
              Masked Beneficiary Query
            </span>
          </div>

          {isLoading ? (
            <div className="p-8 text-center bg-white rounded-xl border border-slate-200">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto mb-2" />
              <p className="text-xs text-slate-500">Searching records...</p>
            </div>
          ) : patientClaims && patientClaims.length > 0 ? (
            <div className="space-y-4">
              {patientClaims.map((item) => (
                <Card key={item.claim_id} className="border-slate-200 overflow-hidden shadow-sm">
                  <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-slate-50 border-b border-slate-200">
                    <div>
                      <span className="text-xs font-mono font-bold text-slate-500">
                        Claim Reference: {item.claim_ref}
                      </span>
                      <h3 className="text-base font-black text-slate-900 mt-0.5">
                        {item.package_name}
                      </h3>
                      <p className="text-xs text-slate-600 flex items-center gap-1.5 mt-0.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        <span>{item.hospital_name}</span>
                      </p>
                    </div>

                    <div className="text-right sm:self-center">
                      <span className="text-xs text-slate-500 block">Billed to Quota</span>
                      <span className="text-xl font-black text-slate-900 font-mono">
                        {formatPKR(item.amount_pkr)}
                      </span>
                    </div>
                  </div>

                  <CardContent className="p-5 space-y-4 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <span className="text-slate-500 block">Admission Period:</span>
                        <span className="font-semibold text-slate-800">
                          {item.admit_date} to {item.discharge_date}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Current Status:</span>
                        <StatusBadge status={item.status} />
                      </div>
                      <div>
                        <span className="text-slate-500 block">Your Verification:</span>
                        {item.patient_confirmed === true ? (
                          <span className="font-bold text-emerald-700">✓ You Confirmed This Admission</span>
                        ) : item.patient_confirmed === false ? (
                          <span className="font-bold text-rose-700">✗ You Disputed This Admission</span>
                        ) : (
                          <span className="text-amber-700 font-semibold">Awaiting Your Confirmation</span>
                        )}
                      </div>
                    </div>

                    {/* Action Controls for Unanswered Claims */}
                    {item.patient_confirmed === null && (
                      <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 bg-amber-50/50 p-4 rounded-xl border border-amber-200">
                        <div className="text-slate-700">
                          <span className="font-bold block text-slate-900">
                            Did you or your family member receive this hospital care?
                          </span>
                          <span className="text-[11px] text-slate-500">
                            If you deny this treatment, the claim will be frozen immediately and audited for ghost billing.
                          </span>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto">
                          <Button
                            size="sm"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white flex-1 sm:flex-none"
                            onClick={() =>
                              responseMutation.mutate({ claimId: item.claim_id, confirmed: true })
                            }
                            isLoading={responseMutation.isPending}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                            Yes, I Received This Care
                          </Button>

                          <Button
                            size="sm"
                            variant="destructive"
                            className="flex-1 sm:flex-none"
                            onClick={() =>
                              responseMutation.mutate({ claimId: item.claim_id, confirmed: false })
                            }
                            isLoading={responseMutation.isPending}
                          >
                            <XCircle className="w-3.5 h-3.5 mr-1" />
                            No, Dispute Treatment
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Complaint Button */}
                    <div className="flex justify-end pt-2">
                      <button
                        onClick={() => setComplaintClaimId(item.claim_id)}
                        className="text-[11px] font-semibold text-rose-600 hover:underline flex items-center gap-1"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Lodge Official Grievance / Overcharging Complaint</span>
                      </button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center bg-white rounded-xl border border-slate-200 text-slate-500 text-sm">
              No claims found billed under this CNIC.
            </div>
          )}
        </div>
      )}

      {/* Complaint Modal */}
      {complaintClaimId && (
        <Card className="border-rose-200 shadow-xl bg-white p-6 space-y-4">
          <div className="flex items-center gap-2 text-rose-700 font-bold text-base">
            <ShieldAlert className="w-5 h-5 text-rose-600" />
            <span>Lodge Beneficiary Grievance</span>
          </div>
          <p className="text-xs text-slate-600">
            Submit a formal complaint to the Khyber Pakhtunkhwa Sehat Card Integrity Cell.
          </p>

          <Select
            label="Grievance Category"
            value={complaintType}
            onChange={(e) => setComplaintType(e.target.value)}
          >
            <option value="TREATMENT_DENIAL">Treatment Never Received (Phantom Billing)</option>
            <option value="OUT_OF_POCKET_DEMAND">Hospital Demanded Out-of-Pocket Cash</option>
            <option value="UPCODING_SUSPICION">Different / Lesser Procedure Was Performed</option>
            <option value="MEDICINE_NOT_PROVIDED">Required Medicines Withheld</option>
          </Select>

          <Textarea
            label="Details of Grievance"
            rows={3}
            value={complaintDetails}
            onChange={(e) => setComplaintDetails(e.target.value)}
            placeholder="Describe what occurred, dates, staff involved, or cash payments demanded..."
            required
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setComplaintClaimId(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => complaintMutation.mutate()}
              isLoading={complaintMutation.isPending}
              disabled={complaintDetails.length < 10}
            >
              Submit Formal Complaint
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
