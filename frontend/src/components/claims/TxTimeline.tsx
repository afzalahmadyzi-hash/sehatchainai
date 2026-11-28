import * as React from "react";
import { CheckCircle2, Clock, XCircle, ExternalLink, Blocks } from "lucide-react";
import { truncateHex } from "@/lib/utils";

export interface TimelineEntry {
  method: string;
  tx_hash?: string;
  status: "PENDING" | "CONFIRMED" | "FAILED";
  timestamp: string;
  block_number?: number;
  actor?: string;
  details?: string;
}

export function TxTimeline({ entries }: { entries: TimelineEntry[] }) {
  const explorerUrl = process.env.NEXT_PUBLIC_EXPLORER_URL || "https://testnet.snowtrace.io";

  if (!entries || entries.length === 0) {
    return (
      <div className="p-4 text-center text-xs text-slate-400 bg-slate-50 rounded-lg border border-slate-200">
        No blockchain audit logs committed yet.
      </div>
    );
  }

  return (
    <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
      {entries.map((entry, idx) => {
        const isMockHash = entry.tx_hash?.startsWith("0xMOCK");

        return (
          <div key={idx} className="relative group">
            {/* Timeline Node Dot */}
            <div className="absolute -left-[19px] top-1 w-4 h-4 rounded-full bg-white border-2 border-emerald-500 flex items-center justify-center">
              {entry.status === "CONFIRMED" && (
                <div className="w-2 h-2 rounded-full bg-emerald-600" />
              )}
              {entry.status === "PENDING" && (
                <div className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              )}
              {entry.status === "FAILED" && (
                <div className="w-2 h-2 rounded-full bg-rose-600" />
              )}
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-900 text-sm">
                  {entry.method}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                    entry.status === "CONFIRMED"
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : entry.status === "PENDING"
                      ? "bg-amber-50 text-amber-700 border border-amber-200"
                      : "bg-rose-50 text-rose-700 border border-rose-200"
                  }`}
                >
                  {entry.status === "CONFIRMED" && <CheckCircle2 className="w-3 h-3" />}
                  {entry.status === "PENDING" && <Clock className="w-3 h-3" />}
                  {entry.status === "FAILED" && <XCircle className="w-3 h-3" />}
                  {entry.status}
                </span>
              </div>

              {entry.details && (
                <p className="text-slate-600 text-xs">{entry.details}</p>
              )}

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono">
                {entry.tx_hash ? (
                  <div className="flex items-center gap-1.5">
                    {isMockHash && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-bold">
                        DEMO HASH
                      </span>
                    )}
                    <a
                      href={`${explorerUrl}/tx/${entry.tx_hash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 hover:text-emerald-700 hover:underline inline-flex items-center gap-1"
                    >
                      <span>{truncateHex(entry.tx_hash, 8, 6)}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <span className="italic text-slate-400">Off-chain queue</span>
                )}

                <div className="flex items-center gap-2">
                  {entry.block_number && (
                    <span className="text-slate-400 flex items-center gap-1">
                      <Blocks className="w-3 h-3" />
                      #{entry.block_number}
                    </span>
                  )}
                  <span>{new Date(entry.timestamp).toLocaleTimeString()}</span>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
