"use client";

import { useEffect, useState } from "react";
import type { StrategyEvent, StrategyStatus } from "@/lib/types";
import { API_BASE } from "@/lib/api";
import { fmtCommodityPrice, fmtDeviation, timeAgo } from "@/lib/utils";

const INSTRUMENTS = ["GOLD", "SILVER", "OIL", "NATURAL_GAS", "COPPER"];

interface Props {
  strategyEvents: StrategyEvent[];
}

export function StrategyPanel({ strategyEvents }: Props) {
  const [status,  setStatus]  = useState<StrategyStatus | null>(null);
  const [loading, setLoading] = useState(false);

  async function fetchStatus() {
    try {
      const res  = await fetch(`${API_BASE}/api/strategy/status`);
      const json = await res.json() as StrategyStatus;
      setStatus(json);
    } catch { /* ignore */ }
  }

  useEffect(() => { void fetchStatus(); }, []);
  useEffect(() => { if (strategyEvents.length > 0) void fetchStatus(); }, [strategyEvents.length]);

  async function toggleStrategy() {
    if (!status) return;
    setLoading(true);
    const endpoint = status.enabled ? "/api/strategy/disable" : "/api/strategy/enable";
    try { await fetch(`${API_BASE}${endpoint}`, { method: "POST" }); }
    finally { setLoading(false); void fetchStatus(); }
  }

  return (
    <div className="term-panel term-panel-accent p-5">
      <div className="term-head">
        <span className="term-section-label">
          Mean Reversion Strategy
          {status && (
            <span className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-4)", marginLeft: "0.75rem", fontWeight: 400 }}>
              SMA{status.config.lookback} · dev ≥{(status.config.deviation * 100).toFixed(0)}% · TP +{(status.config.tpAboveMA * 100).toFixed(1)}% · ${status.config.sizeUsd}/trade
            </span>
          )}
        </span>
        <div className="flex items-center gap-2">
          <span className={`badge ${status?.enabled ? "badge-active" : "badge-inactive"}`}>
            {status?.enabled ? "ACTIVE" : "INACTIVE"}
          </span>
          <button
            className={`term-btn-toggle-${status?.enabled ? "on" : "off"}`}
            onClick={toggleStrategy}
            disabled={loading}
          >
            {status?.enabled ? "DISABLE" : "ENABLE"}
          </button>
        </div>
      </div>

      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}
      >
        {INSTRUMENTS.map((instr) => {
          const state     = status?.instruments[instr];
          const isMeanRev = state?.signal === "MEAN_REV";
          const dev       = state?.deviation ?? null;
          const devPct    = dev !== null ? dev * 100 : null;
          // deviation > 0 means price is BELOW SMA (opportunity)
          const devColor  = devPct !== null
            ? (devPct >= 2 ? "var(--cyan)" : devPct >= 0 ? "var(--text-2)" : "var(--red)")
            : "var(--text-4)";

          return (
            <div
              key={instr}
              className="strat-row"
              style={{
                gridTemplateColumns: "1fr auto",
                borderColor: isMeanRev ? "rgba(0,184,255,0.4)" : undefined,
              }}
            >
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-term" style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text-1)" }}>
                    {instr}
                  </span>
                  {isMeanRev && (
                    <span className="badge badge-mean-rev" style={{ padding: "0.1rem 0.4rem", fontSize: "0.55rem" }}>
                      MEAN_REV
                    </span>
                  )}
                </div>

                {/* SMA value */}
                {state?.sma != null && (
                  <div className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-3)" }}>
                    SMA{status?.config.lookback ?? 20} {fmtCommodityPrice(state.sma)}
                  </div>
                )}

                {/* Deviation from SMA */}
                {devPct !== null && (
                  <div className="font-term" style={{ fontSize: "0.6rem", color: devColor }}>
                    dev {devPct >= 0 ? "+" : ""}{devPct.toFixed(2)}% below SMA
                  </div>
                )}

                {state?.lastAction && (
                  <div className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-4)", marginTop: "0.15rem" }}>
                    {state.lastAction} · {state.lastActionAt ? timeAgo(state.lastActionAt) : ""}
                  </div>
                )}
              </div>

              {/* Deviation bar visual */}
              {devPct !== null && (
                <div style={{ textAlign: "right", minWidth: 60 }}>
                  <div className="font-term" style={{ fontSize: "0.7rem", color: devColor, fontWeight: 600 }}>
                    {fmtDeviation(dev)}
                  </div>
                  <div
                    className="dev-track"
                    style={{ width: 50, marginTop: "0.2rem", marginLeft: "auto" }}
                  >
                    <div
                      className="dev-fill"
                      style={{
                        width: `${Math.min(Math.abs(devPct) / 5 * 100, 100)}%`,
                        background: devColor,
                      }}
                    />
                  </div>
                  <div className="font-term" style={{ fontSize: "0.5rem", color: "var(--text-4)", marginTop: "0.1rem" }}>
                    {state?.sma != null ? "below SMA" : "—"}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
