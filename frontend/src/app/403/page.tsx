import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";

export default function ForbiddenPage() {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 text-center">
      <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-6 shadow-sm">
        <ShieldAlert className="w-10 h-10" />
      </div>
      <span className="text-xs font-mono font-bold text-rose-600 uppercase tracking-widest mb-1">
        Error 403 • Forbidden
      </span>
      <h1 className="text-3xl font-black text-slate-900 tracking-tight">
        Access Denied by Role Policy
      </h1>
      <p className="mt-2 text-sm text-slate-600 max-w-md leading-relaxed">
        Your current role does not have authorization to view this resource.
        The smart contract and backend enforce strict separation of duties: only Auditors may review forensic queues, only Hospitals may submit claims, and only Admins manage empanelment.
      </p>

      <div className="mt-6 flex gap-3">
        <Link
          href="/login"
          className="inline-flex items-center px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition shadow"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Switch Role / Sign In
        </Link>
      </div>
    </div>
  );
}
