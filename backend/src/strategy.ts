/**
 * Mean reversion strategy for commodities.
 *
 * Runs every POLL_INTERVAL_MS (60s).
 * For each instrument, computes the 20-period SMA from the daily price history.
 *
 * BUY signal:
 *   - Current price drops 2%+ below 20-period SMA
 *   - No existing position for this instrument
 *
 * Exits are handled by the risk engine (SL) and broadcaster (MA exits).
 */

import { liveConfig } from "./config/configStore.js";
import { getPrice, getSMA, INSTRUMENTS } from "./priceFeed.js";
import { trader } from "./trader.js";
import { riskEngine } from "./risk.js";
import { logger } from "./logger.js";
import { broadcastStrategyEvent, broadcastConsecutiveLossPause, StrategyEventPayload } from "./ws/broadcaster.js";

const POLL_INTERVAL_MS = 60_000; // check for signals every minute

// ─── State ────────────────────────────────────────────────────────────────────

type Signal     = "MEAN_REV" | "NONE";
type ActionKind = "BOUGHT" | "BLOCKED" | "SKIPPED";

interface InstrumentState {
  signal:           Signal;
  sma:              number | null;
  deviation:        number | null;  // (sma - price) / sma as fraction
  lastAction:       ActionKind | null;
  lastActionDetail: string | null;
  lastActionAt:     string | null;
}

const instrumentStates = new Map<string, InstrumentState>();

function getOrCreateState(instrument: string): InstrumentState {
  let state = instrumentStates.get(instrument);
  if (!state) {
    state = {
      signal:           "NONE",
      sma:              null,
      deviation:        null,
      lastAction:       null,
      lastActionDetail: null,
      lastActionAt:     null,
    };
    instrumentStates.set(instrument, state);
  }
  return state;
}

let enabled: boolean = liveConfig.strategyEnabled;
let pauseUntil = 0;

// ─── Strategy tick ────────────────────────────────────────────────────────────

async function strategyTick(): Promise<void> {
  // Consecutive loss pause
  if (enabled && trader.getConsecutiveLosses() >= liveConfig.riskConsecutiveLossPause) {
    const pauseMs  = liveConfig.riskConsecutiveLossPauseMinutes * 60_000;
    const pauseMin = liveConfig.riskConsecutiveLossPauseMinutes;
    const n        = trader.getConsecutiveLosses();
    pauseUntil = Date.now() + pauseMs;
    trader.resetConsecutiveLosses();
    disable();
    logger.warn("strategy", { msg: `${n} consecutive losses — pausing ${pauseMin} min` });
    broadcastConsecutiveLossPause(n, pauseMin);
  }
  if (!enabled && pauseUntil > 0 && Date.now() >= pauseUntil) {
    pauseUntil = 0;
    enable();
    logger.info("strategy", { msg: "Consecutive loss pause expired — strategy re-enabled" });
  }

  for (const instrument of INSTRUMENTS) {
    await processInstrument(instrument);
  }
}

async function processInstrument(instrument: string): Promise<void> {
  const state = getOrCreateState(instrument);

  // ── Compute SMA ──────────────────────────────────────────────────────────
  const sma = getSMA(instrument, liveConfig.strategyLookback);

  if (sma === undefined) {
    state.signal    = "NONE";
    state.sma       = null;
    state.deviation = null;
    return;
  }

  state.sma = sma;

  const currentPrice = getPrice(instrument);
  if (!currentPrice) {
    state.signal    = "NONE";
    state.deviation = null;
    return;
  }

  // ── Signal detection ─────────────────────────────────────────────────────
  // deviation = (sma - price) / sma  (positive means price is BELOW sma)
  const deviation = (sma - currentPrice) / sma;
  state.deviation = deviation;

  const prevSignal = state.signal;
  state.signal = deviation >= liveConfig.strategyDeviation ? "MEAN_REV" : "NONE";

  if (state.signal !== "NONE" && state.signal !== prevSignal) {
    logger.info("strategy_event", {
      instrument,
      signal:       state.signal,
      currentPrice,
      sma,
      deviation:    (deviation * 100).toFixed(2) + "%",
      enabled,
      msg: `MEAN_REV signal for ${instrument} at ${currentPrice.toFixed(2)} (SMA ${sma.toFixed(2)}, deviation ${(deviation * 100).toFixed(2)}%)`,
    });
  }

  if (!enabled) return;

  const snapshot    = trader.getSnapshot();
  const hasPosition = snapshot.positions.some((p) => p.symbol === instrument);

  // ── BUY signal ─────────────────────────────────────────────────────────
  if (state.signal === "MEAN_REV" && !hasPosition) {
    // Cooldown after stop-out
    const cooldownMs = liveConfig.riskCooldownAfterStopMin * 60_000;
    if (trader.isInCooldown(instrument, cooldownMs)) {
      const detail = `BLOCKED_COOLDOWN: ${liveConfig.riskCooldownAfterStopMin} min cooldown active after SL`;
      recordAction(state, "BLOCKED", detail);
      emitAndLog(instrument, "MEAN_REV", "BLOCKED", detail, currentPrice);
      return;
    }

    // Max entries per instrument
    if (trader.getEntryCount(instrument) >= liveConfig.riskMaxEntriesPerInstrument) {
      const detail = `BLOCKED_MAX_ENTRIES: already entered ${trader.getEntryCount(instrument)}× (max ${liveConfig.riskMaxEntriesPerInstrument})`;
      recordAction(state, "BLOCKED", detail);
      emitAndLog(instrument, "MEAN_REV", "BLOCKED", detail, currentPrice);
      return;
    }

    // Max concurrent positions
    if (snapshot.positions.length >= liveConfig.riskMaxPositions) {
      const detail = `BLOCKED_MAX_POSITIONS: ${snapshot.positions.length}/${liveConfig.riskMaxPositions} open`;
      recordAction(state, "BLOCKED", detail);
      emitAndLog(instrument, "MEAN_REV", "BLOCKED", detail, currentPrice);
      return;
    }

    const qty       = liveConfig.strategySizeUsd / currentPrice;
    const riskCheck = riskEngine.checkBuy(instrument, qty, currentPrice, snapshot);

    if (!riskCheck.ok) {
      const detail = riskCheck.violations[0].message;
      recordAction(state, "BLOCKED", detail);
      emitAndLog(instrument, "MEAN_REV", "BLOCKED", detail, currentPrice);
      return;
    }

    const result = trader.buy(instrument, qty, currentPrice, { slPct: liveConfig.riskSlPct });

    if (result.ok) {
      const detail = `bought ${qty.toFixed(4)} units at ${currentPrice.toFixed(2)} (SMA ${sma.toFixed(2)}, dev ${(deviation * 100).toFixed(2)}%, SL ${(liveConfig.riskSlPct * 100).toFixed(1)}%)`;
      recordAction(state, "BOUGHT", detail);
      emitAndLog(instrument, "MEAN_REV", "BOUGHT", detail, currentPrice, result.trade.total);
      logger.info("trade", {
        tradeId: result.trade.id, side: "buy", symbol: instrument,
        qty, price: currentPrice, total: result.trade.total, balanceAfter: result.trade.balanceAfter,
        sma, deviation, slPct: liveConfig.riskSlPct,
      });
    } else {
      recordAction(state, "SKIPPED", result.error);
      emitAndLog(instrument, "MEAN_REV", "SKIPPED", result.error, currentPrice);
    }
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function recordAction(state: InstrumentState, action: ActionKind, detail: string): void {
  state.lastAction       = action;
  state.lastActionDetail = detail;
  state.lastActionAt     = new Date().toISOString();
}

function emitAndLog(
  symbol: string,
  signal: string,
  action: ActionKind,
  detail: string,
  price: number,
  size?: number,
): void {
  const payload: StrategyEventPayload = {
    symbol,
    signal: signal as "MEAN_REV" | "NONE",
    action,
    detail,
    price,
    ...(size !== undefined ? { size } : {}),
  };
  broadcastStrategyEvent(payload);
  logger.info("strategy_event", { symbol, signal, action, detail, price });
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function enable(): void  { enabled = true; }
export function disable(): void { enabled = false; }
export function isEnabled(): boolean { return enabled; }

export interface StrategyStatus {
  enabled: boolean;
  config: {
    sizeUsd:    number;
    lookback:   number;
    deviation:  number;
    tpAboveMA:  number;
  };
  instruments: Record<string, {
    signal:           Signal;
    sma:              number | null;
    deviation:        number | null;
    lastAction:       ActionKind | null;
    lastActionDetail: string | null;
    lastActionAt:     string | null;
  }>;
}

export function getStatus(): StrategyStatus {
  const instruments: StrategyStatus["instruments"] = {};
  for (const [sym, state] of instrumentStates) {
    instruments[sym] = { ...state };
  }
  return {
    enabled,
    config: {
      sizeUsd:   liveConfig.strategySizeUsd,
      lookback:  liveConfig.strategyLookback,
      deviation: liveConfig.strategyDeviation,
      tpAboveMA: liveConfig.strategyTPAboveMA,
    },
    instruments,
  };
}

// ─── Init ─────────────────────────────────────────────────────────────────────

export function initStrategy(): void {
  // Pre-populate state for all instruments
  for (const instrument of INSTRUMENTS) {
    getOrCreateState(instrument);
  }

  void strategyTick(); // fire immediately
  setInterval(() => { void strategyTick(); }, POLL_INTERVAL_MS);

  logger.info("strategy_event", {
    msg: `Mean reversion strategy initialised — enabled=${enabled}, sizeUsd=${liveConfig.strategySizeUsd}, ` +
         `lookback=${liveConfig.strategyLookback}, deviation=${liveConfig.strategyDeviation * 100}%, ` +
         `tpAboveMA=${liveConfig.strategyTPAboveMA * 100}%`,
  });
}
