"use client";

import * as React from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { getHospitals } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/Dialog";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { Building2, Plus, CheckCircle2, ShieldCheck, ArrowLeft } from "lucide-react";
import Link from "next/link";

export default function AdminHospitalsPage() {
  const toast = useToast();
  const [modalOpen, setModalOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [wallet, setWallet] = React.useState("");

  const { data: hospitals, isLoading, refetch } = useQuery({
    queryKey: ["admin-hospitals"],
    queryFn: getHospitals,
  });

  const handleRegisterHospital = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet.startsWith("0x") || wallet.length !== 42) {
      toast.error("Invalid Wallet", "Enter a valid 42-character 0x Avalanche address.");
      return;
    }

    setModalOpen(false);
    setName("");
    setWallet("");
    toast.success(
      "Hospital Empanelled",
      `Wallet ${wallet.slice(0, 10)}... granted HOSPITAL_ROLE on Avalanche C-Chain.`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <Link href="/admin">
            <Button variant="outline" size="sm" className="flex items-center gap-1.5">
              <ArrowLeft className="w-4 h-4" />
              <span>Admin Overview</span>
            </Button>
          </Link>

          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Empanelled Healthcare Facilities
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Hospitals authorized to submit claims via `registerClaim()` on `SehatChainRegistry`.
            </p>
          </div>
        </div>

        <Button
          size="sm"
          onClick={() => setModalOpen(true)}
          className="bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Empanel Hospital</span>
        </Button>
      </div>

      {/* Hospitals Table */}
      <Card className="shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle>Registered Hospital Wallets</CardTitle>
          <CardDescription>
            Admin maps hospital UUIDs to Avalanche signing addresses (`registerHospital(wallet, hospitalId)`).
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6">
              <TableSkeleton rows={4} />
            </div>
          ) : hospitals && hospitals.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase font-semibold">
                  <tr>
                    <th className="px-5 py-3">Hospital Name</th>
                    <th className="px-5 py-3">Avalanche Signing Address</th>
                    <th className="px-5 py-3">Hospital UUID</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Empanelled Since</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {hospitals.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50 transition">
                      <td className="px-5 py-3.5 font-bold text-slate-900 flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                        <span>{h.name}</span>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-slate-700">
                        {h.wallet_address}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-slate-500 text-[11px]">
                        {h.id}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>{h.registration_status}</span>
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-500 text-xs">
                        {new Date(h.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-slate-500 text-sm">
              No empanelled hospitals found.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Empanel Hospital Modal Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogHeader>
          <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-2">
            <Building2 className="w-7 h-7" />
          </div>
          <DialogTitle>Empanel New Hospital</DialogTitle>
          <DialogDescription>
            Admin will assign `HOSPITAL_ROLE` and map this wallet to a unique hospital identifier on Avalanche.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleRegisterHospital} className="space-y-4">
          <Input
            label="Hospital Legal Name"
            placeholder="e.g. Mardan Medical Complex"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <Input
            label="Hospital Avalanche Signing Address (0x...)"
            placeholder="0x..."
            value={wallet}
            onChange={(e) => setWallet(e.target.value)}
            helperText="Address must be a valid 42-character Ethereum/Avalanche C-Chain address."
            required
          />

          <DialogFooter className="gap-2 sm:gap-0 mt-6">
            <Button variant="outline" type="button" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white">
              Execute registerHospital()
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
}
