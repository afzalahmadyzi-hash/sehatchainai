"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, Activity, FilePlus, UserCheck, Flame, Cpu } from "lucide-react";

export default function Navbar() {
  const pathname = usePathname();

  const links = [
    { href: "/", label: "Executive Dashboard", icon: Activity },
    { href: "/claims", label: "Claims Audit", icon: ShieldCheck },
    { href: "/submit-claim", label: "Hospital Portal", icon: FilePlus },
    { href: "/patient-portal", label: "Citizen Verification", icon: UserCheck },
    { href: "/demo-sandbox", label: "Tamper Sandbox", icon: Flame },
  ];

  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center space-x-3">
            <Link href="/" className="flex items-center space-x-2.5">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-emerald-700 to-teal-700 bg-clip-text text-transparent">
                  SehatChain AI
                </span>
                <span className="block text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                  Avalanche • KP Sehat Card
                </span>
              </div>
            </Link>
          </div>

          <nav className="hidden md:flex space-x-1">
            {links.map((link) => {
              const Icon = link.icon;
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`inline-flex items-center px-3.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-emerald-50 text-emerald-800 font-semibold"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  <Icon className={`w-4 h-4 mr-2 ${isActive ? "text-emerald-600" : "text-slate-400"}`} />
                  {link.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center space-x-2">
            <div className="hidden sm:flex items-center px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 mr-2 animate-pulse" />
              Avalanche C-Chain
            </div>
            <div className="flex items-center px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
              <Cpu className="w-3.5 h-3.5 mr-1" />
              AI Agent Active
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
