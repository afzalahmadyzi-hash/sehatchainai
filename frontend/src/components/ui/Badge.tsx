import * as React from "react";
import { cn } from "@/lib/utils";
import { ClaimStatus, ClaimStatusCode, RiskLevel } from "../../../types/contract";
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Send,
  XCircle,
  HelpCircle,
  ShieldCheck,
  ShieldAlert,
} from "lucide-react";

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "default" | "secondary" | "outline" | "success" | "warning" | "destructive" | "purple";
}

export function Badge({
  className,
  variant = "default",
  ...props
}: BadgeProps) {
  const variants = {
    default: "bg-slate-900 text-slate-50 border-transparent",
    secondary: "bg-slate-100 text-slate-800 border-slate-200",
    outline: "text-slate-700 border-slate-300 bg-transparent",
    success: "bg-emerald-50 text-emerald-700 border-emerald-200",
    warning: "bg-amber-50 text-amber-700 border-amber-200",
    destructive: "bg-rose-50 text-rose-700 border-rose-200",
    purple: "bg-purple-50 text-purple-700 border-purple-200",
  };

  return (
    <div
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2",
        variants[variant],
        className
      )}
      {...props}
    />
  );
}

/**
 * StatusBadge ensures accessibility by displaying both an explicit textual label
 * and a status icon so status is NEVER conveyed by color alone (WCAG 2.1 AA).
 */
export function StatusBadge({ status, className }: { status: ClaimStatus; className?: string }) {
  switch (status) {
    case ClaimStatusCode.SUBMITTED:
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200",
            className
          )}
        >
          <Send className="w-3 h-3 text-blue-500" aria-hidden="true" />
          <span>SUBMITTED</span>
        </span>
      );
    case ClaimStatusCode.UNDER_REVIEW:
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200",
            className
          )}
        >
          <Clock className="w-3 h-3 text-amber-500" aria-hidden="true" />
          <span>UNDER REVIEW</span>
        </span>
      );
    case ClaimStatusCode.APPROVED:
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200",
            className
          )}
        >
          <CheckCircle2 className="w-3 h-3 text-emerald-500" aria-hidden="true" />
          <span>APPROVED</span>
        </span>
      );
    case ClaimStatusCode.REJECTED:
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200",
            className
          )}
        >
          <XCircle className="w-3 h-3 text-rose-500" aria-hidden="true" />
          <span>REJECTED</span>
        </span>
      );
    case ClaimStatusCode.ESCALATED:
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200",
            className
          )}
        >
          <AlertTriangle className="w-3 h-3 text-purple-500" aria-hidden="true" />
          <span>ESCALATED</span>
        </span>
      );
    default:
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200",
            className
          )}
        >
          <HelpCircle className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span>NONE</span>
        </span>
      );
  }
}

/**
 * RiskBadge displays risk level along with numeric score or severity icon.
 */
export function RiskBadge({
  level,
  score,
  className,
}: {
  level: RiskLevel;
  score?: number;
  className?: string;
}) {
  switch (level) {
    case "LOW":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200",
            className
          )}
        >
          <ShieldCheck className="w-3 h-3 text-emerald-600" aria-hidden="true" />
          <span>LOW {score !== undefined && `(${score})`}</span>
        </span>
      );
    case "MEDIUM":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200",
            className
          )}
        >
          <Clock className="w-3 h-3 text-amber-600" aria-hidden="true" />
          <span>MEDIUM {score !== undefined && `(${score})`}</span>
        </span>
      );
    case "HIGH":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200",
            className
          )}
        >
          <AlertTriangle className="w-3 h-3 text-orange-600" aria-hidden="true" />
          <span>HIGH {score !== undefined && `(${score})`}</span>
        </span>
      );
    case "CRITICAL":
      return (
        <span
          className={cn(
            "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200",
            className
          )}
        >
          <ShieldAlert className="w-3 h-3 text-rose-600" aria-hidden="true" />
          <span>CRITICAL {score !== undefined && `(${score})`}</span>
        </span>
      );
  }
}
