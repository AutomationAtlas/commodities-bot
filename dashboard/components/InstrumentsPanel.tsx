"use client";

import type { CommodityPriceData } from "@/lib/types";
import { fmtCommodityPrice } from "@/lib/utils";

const INSTRUMENTS = [
  { symbol: "GOLD",        name: "SPDR Gold Shares (GLD)",        unit: "USD/share" },
  { symbol: "SILVER",      name: "iShares Silver Trust (SLV)",    unit: "USD/share" },
  { symbol: "OIL",         name: "US Oil Fund (USO)",             unit: "USD/share" },
  { symbol: "NATURAL_GAS", name: "US Natural Gas Fund (UNG)",     unit: "USD/share" },
  { symbol: "COPPER",      name: "US Copper Index Fund (CPER)",   unit: "USD/share" },
];

interface Props {
  pricesData: Record<string, CommodityPriceData>;
}

export function InstrumentsPanel({ pricesData }: Props) {
  return (
    <div className="term-panel term-panel-accent p-5">
      <div className="term-head">
        <span className="term-section-label">Live Commodity Prices</span>
        <span className="font-term" style={{ fontSize: "0.6rem", color: "var(--text-4)" }}>
          ALPHA VANTAGE · DAILY CLOSE · MEAN REVERSION
        </span>
      </div>

      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}
      >
        {INSTRUMENTS.map(({ symbol, name, unit }) => {
          const data = pricesData[symbol];

          // Compute day change if open is available
          const dayChange     = data ? data.price - data.open : null;
          const dayChangePct  = data && data.open > 0 ? (dayChange! / data.open) * 100 : null;
          const isUp          = dayChange !== null && dayChange >= 0;

          return (
            <div key={symbol} className="instr-row" style={{ gridTemplateColumns: "1fr auto" }}>
              <div>
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="font-term" style={{ fontSize: "0.8rem", fontWeight: 700, color: "var(--text-1)" }}>
                    {symbol}
                  </span>
                  {data && dayChangePct !== null && (
                    <span
                      className="font-term"
                      style={{
                        fontSize: "0.6rem",
                        color: isUp ? "var(--green)" : "var(--red)",
                        fontWeight: 600,
                      }}
                    >
                      {isUp ? "▲" : "▼"} {Math.abs(dayChangePct).toFixed(2)}%
                    </span>
                  )}
                </div>
                <div className="font-ui" style={{ fontSize: "0.6rem", color: "var(--text-4)", marginBottom: "0.25rem" }}>
                  {name}
                </div>
                {data ? (
                  <>
                    <div className="flex gap-3">
                      <div>
                        <span className="term-section-label" style={{ fontSize: "0.5rem" }}>OPEN </span>
                        <span className="font-term" style={{ fontSize: "0.65rem", color: "var(--text-2)" }}>
                          {fmtCommodityPrice(data.open)}
                        </span>
                      </div>
                      <div>
                        <span className="term-section-label" style={{ fontSize: "0.5rem" }}>HIGH </span>
                        <span className="font-term" style={{ fontSize: "0.65rem", color: "var(--green)" }}>
                          {fmtCommodityPrice(data.high)}
                        </span>
                      </div>
                      <div>
                        <span className="term-section-label" style={{ fontSize: "0.5rem" }}>LOW </span>
                        <span className="font-term" style={{ fontSize: "0.65rem", color: "var(--red)" }}>
                          {fmtCommodityPrice(data.low)}
                        </span>
                      </div>
                    </div>
                    <div className="font-term" style={{ fontSize: "0.55rem", color: "var(--text-4)", marginTop: "0.2rem" }}>
                      {data.timestamp} · {unit}
                    </div>
                  </>
                ) : (
                  <div className="font-term" style={{ fontSize: "0.65rem", color: "var(--text-4)" }}>
                    Waiting for prices…
                  </div>
                )}
              </div>

              {data && (
                <div style={{ textAlign: "right" }}>
                  <div className="font-term" style={{ fontSize: "0.9rem", fontWeight: 600, color: isUp ? "var(--green)" : "var(--red)" }}>
                    {fmtCommodityPrice(data.price)}
                  </div>
                  <div className="font-term" style={{ fontSize: "0.55rem", color: "var(--text-3)" }}>
                    CLOSE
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
