import * as React from "react";
import { cn } from "@/lib/utils";
import { RiskLevel } from "../../../types/contract";

export function RiskGauge({
  score,
  level,
  size = 140,
}: {
  score: number;
  level: RiskLevel;
  size?: number;
}) {
  const strokeWidth = 12;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  // Semicircle gauge: strokeDashoffset based on score / 100
  const progress = Math.min(100, Math.max(0, score));
  const strokeDashoffset = circumference - (progress / 100) * (circumference / 2);

  let strokeColor = "#10b981"; // LOW (green)
  if (level === "MEDIUM") strokeColor = "#f59e0b"; // amber
  if (level === "HIGH") strokeColor = "#f97316"; // orange
  if (level === "CRITICAL") strokeColor = "#ef4444"; // red

  return (
    <div className="flex flex-col items-center justify-center relative">
      <svg width={size} height={size / 1.5} className="overflow-visible">
        {/* Background Arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={circumference / 2}
          strokeLinecap="round"
          transform={`rotate(180 ${size / 2} ${size / 2})`}
        />
        {/* Progress Arc */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform={`rotate(180 ${size / 2} ${size / 2})`}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      {/* Centered Score */}
      <div className="absolute top-[35%] flex flex-col items-center">
        <span className="text-3xl font-black text-slate-900 tracking-tight leading-none">
          {score}
        </span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono mt-0.5">
          / 100 Risk
        </span>
      </div>
      <div className="mt-1">
        <span
          className={cn(
            "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider",
            level === "LOW" && "bg-emerald-50 text-emerald-700 border border-emerald-200",
            level === "MEDIUM" && "bg-amber-50 text-amber-700 border border-amber-200",
            level === "HIGH" && "bg-orange-50 text-orange-700 border border-orange-200",
            level === "CRITICAL" && "bg-rose-50 text-rose-700 border border-rose-200"
          )}
        >
          {level} RISK
        </span>
      </div>
    </div>
  );
}
