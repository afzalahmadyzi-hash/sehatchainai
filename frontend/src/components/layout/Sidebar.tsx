"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  FilePlus,
  FileText,
  ShieldAlert,
  Building2,
  CheckCircle,
  Blocks,
  UserCheck,
  X,
  History,
} from "lucide-react";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();

  const role = user?.role || "HOSPITAL";

  const hospitalNav = [
    { label: "Dashboard", href: "/hospital", icon: LayoutDashboard },
    { label: "Claims Registry", href: "/hospital/claims", icon: FileText },
    { label: "New Claim", href: "/hospital/claims/new", icon: FilePlus },
  ];

  const auditorNav = [
    { label: "Audit Queue", href: "/auditor", icon: ShieldAlert },
    { label: "Claims History", href: "/hospital/claims", icon: History },
  ];

  const adminNav = [
    { label: "System Overview", href: "/admin", icon: LayoutDashboard },
    { label: "Analytics", href: "/admin/analytics", icon: FileText },
    { label: "Hospitals & Wallets", href: "/admin/hospitals", icon: Building2 },
    { label: "All Claims", href: "/hospital/claims", icon: FileText },
  ];

  const publicNav = [
    { label: "Public Verifier", href: "/verify", icon: CheckCircle },
    { label: "Patient Portal", href: "/patient", icon: UserCheck },
  ];

  let currentNav = hospitalNav;
  if (role === "AUDITOR") currentNav = auditorNav;
  else if (role === "ADMIN") currentNav = adminNav;

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 backdrop-blur-sm md:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Drawer */}
      <aside
        className={cn(
          "fixed top-0 bottom-0 left-0 z-50 w-64 bg-slate-900 text-white flex flex-col border-r border-slate-800 transition-transform duration-200 ease-in-out md:static md:translate-x-0",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-5 border-b border-slate-800">
          <Link href="/" className="flex items-center gap-2.5 group">
            <div className="w-8 h-8 rounded-lg bg-emerald-500 flex items-center justify-center text-slate-950 font-black shadow-md shadow-emerald-500/20 group-hover:bg-emerald-400 transition">
              <Blocks className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-white block leading-tight">
                SehatChain <span className="text-emerald-400">AI</span>
              </span>
              <span className="text-[10px] text-slate-400 uppercase tracking-widest block font-mono">
                Avalanche Fuji
              </span>
            </div>
          </Link>

          <button
            onClick={onClose}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 py-4 px-3 space-y-6 overflow-y-auto">
          <div>
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 font-mono">
              {role} Console
            </p>
            <nav className="space-y-1">
              {currentNav.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => onClose()}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                      isActive
                        ? "bg-emerald-500/15 text-emerald-400 font-semibold border-l-2 border-emerald-500"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    )}
                  >
                    <Icon className={cn("w-4 h-4", isActive ? "text-emerald-400" : "text-slate-400")} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div>
            <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 font-mono">
              Public & Verifiers
            </p>
            <nav className="space-y-1">
              {publicNav.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => onClose()}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                      isActive
                        ? "bg-emerald-500/15 text-emerald-400 font-semibold border-l-2 border-emerald-500"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    )}
                  >
                    <Icon className={cn("w-4 h-4", isActive ? "text-emerald-400" : "text-slate-400")} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Chain & Security Info Footer */}
        <div className="p-3 border-t border-slate-800 bg-slate-950/60">
          <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
            <span>Avalanche C-Chain</span>
            <span className="flex items-center gap-1 text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              Fuji 43113
            </span>
          </div>
          <p className="text-[10px] text-slate-400 mt-1">Zero PII • SHA-256 Fingerprints</p>
        </div>
      </aside>
    </>
  );
}
