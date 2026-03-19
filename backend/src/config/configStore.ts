/**
 * Live config singleton — seeded from env at startup, mutable via POST /api/config.
 * strategy.ts and risk.ts import from here instead of directly from env.ts.
 *
 * Persistence: saveConfig() writes liveConfig to backend/data/liveConfig.json.
 * loadConfig() reads it back on startup (call before anything else initializes).
 */

import fs from "fs";
import path from "path";
import { config } from "./env.js";

const DATA_DIR = path.resolve(__dirname, "../../../data");
const CFG_FILE = path.join(DATA_DIR, "liveConfig.json");

export interface LiveConfig {
  // Price feed
  pricePollIntervalMs: number;
  // Strategy — mean reversion
  strategyEnabled:   boolean;
  strategySizeUsd:   number;
  strategyLookback:  number;      // MA period (default 20)
  strategyDeviation: number;      // buy when price drops this % below SMA (default 0.02)
  strategyTPAboveMA: number;      // TP when price rises this % above SMA (default 0.015)
  // Circuit breakers
  riskMaxPositions:                number;
  riskDailyLossCapPct:             number;
  riskConsecutiveLossPause:        number;
  riskConsecutiveLossPauseMinutes: number;
  riskCooldownAfterStopMin:        number;
  riskMaxEntriesPerInstrument:     number;
  // Risk / exits
  riskHardStopPct: number;
  riskSlPct:       number;
}

export const liveConfig: LiveConfig = {
  pricePollIntervalMs:             900_000,   // 15 min — AV free tier: 25 req/day
  strategyEnabled:                 config.strategyEnabled,
  strategySizeUsd:                 config.strategySizeUsd,
  strategyLookback:                config.strategyLookback,
  strategyDeviation:               config.strategyDeviation,
  strategyTPAboveMA:               config.strategyTPAboveMA,
  riskMaxPositions:                3,
  riskDailyLossCapPct:             0.05,   // halt if portfolio drops 5% in a session
  riskConsecutiveLossPause:        3,
  riskConsecutiveLossPauseMinutes: 60,
  riskCooldownAfterStopMin:        30,
  riskMaxEntriesPerInstrument:     2,
  riskHardStopPct:                 config.riskHardStopPct,
  riskSlPct:                       config.riskSlPct,
};

// ─── Persistence ──────────────────────────────────────────────────────────────

export function saveConfig(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CFG_FILE, JSON.stringify(liveConfig, null, 2), "utf-8");
  } catch (err) {
    console.error("[configStore] Failed to save liveConfig:", err);
  }
}

export function loadConfig(): void {
  try {
    if (!fs.existsSync(CFG_FILE)) return;
    const raw = fs.readFileSync(CFG_FILE, "utf-8");
    const saved = JSON.parse(raw) as Partial<LiveConfig>;
    Object.assign(liveConfig, saved);
  } catch (err) {
    console.error("[configStore] Failed to load liveConfig — using defaults:", err);
  }
}
