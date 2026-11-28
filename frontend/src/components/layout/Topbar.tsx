"use client";

import * as React from "react";
import Link from "next/link";
import { useAuth, DEMO_USERS } from "@/lib/auth/AuthContext";
import { Role } from "../../../types/contract";
import {
  Menu,
  LogOut,
  User,
  ShieldAlert,
  Building2,
  Lock,
  ChevronDown,
  Presentation,
} from "lucide-react";

interface TopbarProps {
  onToggleSidebar: () => void;
}

export function Topbar({ onToggleSidebar }: TopbarProps) {
  const { user, login, logout } = useAuth();
  const [roleMenuOpen, setRoleMenuOpen] = React.useState(false);
  const [presenterOpen, setPresenterOpen] = React.useState(false);
  const isMockMode = process.env.NEXT_PUBLIC_USE_MOCKS !== "false";

  const currentRole = user?.role || "HOSPITAL";

  const handleRoleSwitch = (newRole: Role) => {
    login(newRole);
    setRoleMenuOpen(false);
  };

  return (
    <header className="h-16 border-b border-slate-200 bg-white sticky top-0 z-30 flex items-center justify-between px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          onClick={onToggleSidebar}
          className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          aria-label="Open navigation sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Demo Mode Badge */}
        {isMockMode && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold tracking-wide">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span>DEMO MOCKS ACTIVE</span>
            <span className="hidden sm:inline text-[10px] text-amber-600 font-normal">
              (Phase 1 Typed Engine)
            </span>
          </div>
        )}
      </div>

      {/* Right User Actions */}
      <div className="flex items-center gap-3">
        {/* Presenter Mode Toggle */}
        <div className="relative">
          <button
            onClick={() => setPresenterOpen(!presenterOpen)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
              presenterOpen
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
            aria-expanded={presenterOpen}
            aria-label="Toggle Presenter Mode Demo Steps"
          >
            <Presentation className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Presenter</span>
          </button>
          {presenterOpen && (
            <div className="absolute right-0 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl z-50">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono mb-2">
                7-Step Hackathon Demo Steps
              </div>
              <ol className="space-y-1.5 text-xs text-slate-700">
                <li>1. <Link href="/hospital/claims/new" onClick={() => setPresenterOpen(false)} className="text-emerald-700 font-semibold hover:underline">Clean Claim</Link> (Appendectomy &le; cap)</li>
                <li>2. <Link href="/hospital/claims/new" onClick={() => setPresenterOpen(false)} className="text-emerald-700 font-semibold hover:underline">Rate Revert</Link> (AmountAboveRate)</li>
                <li>3. <Link href="/auditor" onClick={() => setPresenterOpen(false)} className="text-purple-700 font-semibold hover:underline">Volume Spike Escalated</Link></li>
                <li>4. <Link href="/patient" onClick={() => setPresenterOpen(false)} className="text-blue-700 font-semibold hover:underline">Patient Dispute</Link> (No treatment)</li>
                <li>5. <Link href="/auditor" onClick={() => setPresenterOpen(false)} className="text-purple-700 font-semibold hover:underline">Auditor Reject</Link> (&ge;20 char reason)</li>
                <li>6. <Link href="/verify" onClick={() => setPresenterOpen(false)} className="text-rose-700 font-semibold hover:underline">Tamper MISMATCH</Link></li>
                <li>7. <Link href="/admin/analytics" onClick={() => setPresenterOpen(false)} className="text-slate-900 font-semibold hover:underline">Admin Analytics</Link></li>
              </ol>
            </div>
          )}
        </div>

        {/* Quick Role Switcher for Hackathon Demo */}
        <div className="relative">
          <button
            onClick={() => setRoleMenuOpen(!roleMenuOpen)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-expanded={roleMenuOpen}
            aria-label="Switch active role"
          >
            {currentRole === "ADMIN" && <Lock className="w-3.5 h-3.5 text-blue-600" />}
            {currentRole === "AUDITOR" && <ShieldAlert className="w-3.5 h-3.5 text-purple-600" />}
            {currentRole === "HOSPITAL" && <Building2 className="w-3.5 h-3.5 text-emerald-600" />}
            {currentRole === "PATIENT" && <User className="w-3.5 h-3.5 text-slate-600" />}
            <span>Role: {currentRole}</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {roleMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setRoleMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 animate-in fade-in zoom-in-95 duration-100">
                <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono">
                  Switch Active Role
                </div>
                {(["HOSPITAL", "AUDITOR", "ADMIN", "PATIENT"] as Role[]).map((r) => (
                  <button
                    key={r}
                    onClick={() => handleRoleSwitch(r)}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition ${
                      currentRole === r
                        ? "bg-emerald-50 text-emerald-700 font-semibold"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span>{DEMO_USERS[r].name.split("(")[0]}</span>
                    <span className="text-[10px] font-mono uppercase text-slate-400">{r}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* User Identity Info */}
        <div className="hidden lg:flex flex-col text-right">
          <span className="text-xs font-semibold text-slate-900 leading-tight">
            {user?.name || "Demo User"}
          </span>
          <span className="text-[10px] text-slate-500 font-mono truncate max-w-[180px]">
            {user?.email || "user@sehatchain.gov.pk"}
          </span>
        </div>

        {/* Logout */}
        <button
          onClick={logout}
          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
