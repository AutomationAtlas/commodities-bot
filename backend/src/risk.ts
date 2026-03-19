import { config } from "./config/env";
import { liveConfig } from "./config/configStore";
import type { PortfolioSnapshot, Position } from "./trader";

// ─── Types ────────────────────────────────────────────────────────────────────

export type RiskRule =
  | "MAX_POSITION_SIZE"
  | "MAX_OPEN_POSITIONS"
  | "ORDER_SIZE_CAP"
  | "STOP_LOSS"
  | "DAILY_LOSS_LIMIT"
  | "HALTED"
  | "MA_EXIT"
  | "TP"
  | "GAP_STOP";

export interface RiskViolation {
  rule: RiskRule;
  message: string;
  symbol?: string;
}

export interface PreTradeCheck {
  ok: boolean;
  violations: RiskViolation[];
}

export interface ExitSignal {
  type: "SL" | "MA_EXIT" | "TP" | "GAP_STOP";
  reason: string;
  qtyPct: number; // fraction of position to sell (0–1)
}

// ─── Limits ───────────────────────────────────────────────────────────────────

const LIMITS = {
  MAX_POSITION_PCT:   0.30,   // 30% of portfolio per position
  MAX_ORDER_NOTIONAL: 5000,   // max $ per single trade
} as const;

// ─── Exit evaluation (mean reversion — MA-based exits) ───────────────────────

/**
 * Check if a position should be exited.
 * @param position - current position snapshot
 * @param sma      - current 20-period SMA for the instrument (or undefined if unavailable)
 */
export function checkExits(position: Position, sma?: number): ExitSignal[] {
  const signals: ExitSignal[] = [];
  const { currentPrice, entryPrice, slPct } = position;

  // ── Gap stop: price crashes hard (e.g. news event) ────────────────────────
  const dropPct = entryPrice > 0 ? (entryPrice - currentPrice) / entryPrice : 0;
  if (dropPct >= liveConfig.riskHardStopPct) {
    signals.push({
      type:   "SL",
      reason: `gap stop: price dropped ${(dropPct * 100).toFixed(2)}% from entry ${entryPrice.toFixed(2)}`,
      qtyPct: 1,
    });
    return signals;
  }

  // ── Stop-loss ──────────────────────────────────────────────────────────────
  const sl       = slPct > 0 ? slPct : liveConfig.riskSlPct;
  const slPrice  = entryPrice * (1 - sl);
  if (currentPrice <= slPrice) {
    signals.push({
      type:   "SL",
      reason: `SL hit: ${currentPrice.toFixed(2)} ≤ ${slPrice.toFixed(2)} (${(sl * 100).toFixed(1)}% SL)`,
      qtyPct: 1,
    });
    return signals;
  }

  // ── MA-based exits (only when SMA is available) ──────────────────────────
  if (sma !== undefined && sma > 0) {
    // TP: price reaches +strategyTPAboveMA above SMA
    const tpPrice = sma * (1 + liveConfig.strategyTPAboveMA);
    if (currentPrice >= tpPrice) {
      signals.push({
        type:   "TP",
        reason: `TP hit: ${currentPrice.toFixed(2)} ≥ ${tpPrice.toFixed(2)} (SMA ${sma.toFixed(2)} +${(liveConfig.strategyTPAboveMA * 100).toFixed(1)}%)`,
        qtyPct: 1,
      });
      return signals;
    }

    // MA cross: price returned to SMA (mean reversion complete)
    if (currentPrice >= sma) {
      signals.push({
        type:   "MA_EXIT",
        reason: `MA cross: price ${currentPrice.toFixed(2)} returned to SMA ${sma.toFixed(2)}`,
        qtyPct: 1,
      });
      return signals;
    }
  }

  return signals;
}

// ─── Risk engine ──────────────────────────────────────────────────────────────

class RiskEngine {
  private halted = false;
  private haltReason: string | null = null;
  readonly sessionOpenValue: number;

  constructor(sessionOpenValue: number) {
    this.sessionOpenValue = sessionOpenValue;
  }

  isHalted(): boolean            { return this.halted; }
  getHaltReason(): string | null { return this.haltReason; }
  getLimits(): typeof LIMITS     { return LIMITS; }

  halt(reason: string): void {
    this.halted     = true;
    this.haltReason = reason;
  }

  resume(paperMode: boolean): { ok: boolean; error?: string } {
    if (!paperMode) return { ok: false, error: "resume only allowed in paper trading mode" };
    this.halted     = false;
    this.haltReason = null;
    return { ok: true };
  }

  checkBuy(
    symbol: string,
    qty: number,
    price: number,
    snapshot: PortfolioSnapshot,
  ): PreTradeCheck {
    if (this.halted) {
      return { ok: false, violations: [{ rule: "HALTED", message: `trading halted: ${this.haltReason}` }] };
    }

    const violations: RiskViolation[] = [];
    const notional       = qty * price;
    const portfolioValue = Math.max(snapshot.portfolioValue, 0.0001);

    if (notional > LIMITS.MAX_ORDER_NOTIONAL) {
      violations.push({
        rule:    "ORDER_SIZE_CAP",
        symbol,
        message: `order notional $${notional.toFixed(2)} exceeds cap of $${LIMITS.MAX_ORDER_NOTIONAL}`,
      });
    }

    const isNewSymbol = !snapshot.positions.find((p) => p.symbol === symbol);
    if (isNewSymbol && snapshot.positions.length >= liveConfig.riskMaxPositions) {
      violations.push({
        rule:    "MAX_OPEN_POSITIONS",
        symbol,
        message: `already at max ${liveConfig.riskMaxPositions} open positions`,
      });
    }

    const existing      = snapshot.positions.find((p) => p.symbol === symbol);
    const newPositionMv = (existing?.marketValue ?? 0) + notional;
    if (newPositionMv / portfolioValue > LIMITS.MAX_POSITION_PCT) {
      violations.push({
        rule:    "MAX_POSITION_SIZE",
        symbol,
        message: `position would be ${((newPositionMv / portfolioValue) * 100).toFixed(1)}% of portfolio (max ${LIMITS.MAX_POSITION_PCT * 100}%)`,
      });
    }

    return { ok: violations.length === 0, violations };
  }

  checkSell(): PreTradeCheck {
    if (this.halted) {
      return { ok: false, violations: [{ rule: "HALTED", message: `trading halted: ${this.haltReason}` }] };
    }
    return { ok: true, violations: [] };
  }

  isDailyLossBreached(snapshot: PortfolioSnapshot): boolean {
    const drawdownPct = ((snapshot.portfolioValue - this.sessionOpenValue) / this.sessionOpenValue) * 100;
    return drawdownPct < -liveConfig.riskDailyLossCapPct * 100;
  }
}

export const riskEngine = new RiskEngine(config.paperBalance);
