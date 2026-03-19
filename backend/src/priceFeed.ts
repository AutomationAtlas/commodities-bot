/**
 * Alpha Vantage price feed for commodity ETF proxies.
 *
 * Polls TIME_SERIES_DAILY for each instrument every pricePollIntervalMs (default 15 min).
 * Free tier: 25 requests/day — with 5 instruments per poll, 15 min interval is safe.
 *
 * Stores latest close price + last 25 daily closes for SMA calculation.
 */

import { config } from "./config/env.js";
import { liveConfig } from "./config/configStore.js";
import { logger } from "./logger.js";

// ─── Instrument list ──────────────────────────────────────────────────────────

export const INSTRUMENTS = ["GOLD", "SILVER", "OIL", "NATURAL_GAS", "COPPER"] as const;

export type Instrument = typeof INSTRUMENTS[number];

// Mapping from our instrument names to Alpha Vantage ETF symbols
const AV_SYMBOL: Record<string, string> = {
  GOLD:        "GLD",   // SPDR Gold Shares ETF
  SILVER:      "SLV",   // iShares Silver Trust ETF
  OIL:         "USO",   // United States Oil Fund
  NATURAL_GAS: "UNG",   // United States Natural Gas Fund
  COPPER:      "CPER",  // United States Copper Index Fund
};

// ─── Price data interface ─────────────────────────────────────────────────────

export interface CommodityPriceData {
  price: number;         // latest daily close
  open: number;
  high: number;
  low: number;
  timestamp: string;     // date string of latest bar (e.g. "2024-01-15")
  priceHistory: number[]; // last 25 daily closes, oldest first
}

// ─── In-memory price store ────────────────────────────────────────────────────

const priceCache = new Map<string, CommodityPriceData>();

// ─── Fetch TIME_SERIES_DAILY for one instrument ───────────────────────────────

async function fetchDailySeries(instrument: string): Promise<void> {
  if (!config.alphaVantageApiKey) return; // no key — skip silently

  const avSymbol = AV_SYMBOL[instrument];
  const url =
    `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY` +
    `&symbol=${avSymbol}&outputsize=compact&apikey=${config.alphaVantageApiKey}`;

  try {
    const res  = await fetch(url);
    if (!res.ok) {
      logger.warn("price_feed", { msg: `AV HTTP ${res.status}`, instrument, avSymbol });
      return;
    }

    const body   = await res.json() as Record<string, unknown>;
    const series = body["Time Series (Daily)"] as Record<string, Record<string, string>> | undefined;

    if (!series) {
      // Could be a rate-limit or API key error
      const info = body["Information"] ?? body["Note"] ?? "unknown";
      logger.warn("price_feed", { msg: "AV no time series", instrument, info });
      return;
    }

    // Sort dates descending, take last 25
    const dates        = Object.keys(series).sort().reverse().slice(0, 25);
    // priceHistory: oldest first
    const priceHistory = dates.slice().reverse().map((d) => parseFloat(series[d]["4. close"]));
    const latest       = series[dates[0]];

    priceCache.set(instrument, {
      price:        parseFloat(latest["4. close"]),
      open:         parseFloat(latest["1. open"]),
      high:         parseFloat(latest["2. high"]),
      low:          parseFloat(latest["3. low"]),
      timestamp:    dates[0],
      priceHistory,
    });

    logger.info("price_feed", {
      msg:       `Updated ${instrument} (${avSymbol})`,
      price:     parseFloat(latest["4. close"]),
      date:      dates[0],
      histLen:   priceHistory.length,
    });
  } catch (err) {
    logger.error("price_feed", { msg: `Failed to fetch ${instrument}`, err: String(err) });
  }
}

// ─── Poll all instruments ─────────────────────────────────────────────────────

async function pollAllInstruments(): Promise<void> {
  if (!config.alphaVantageApiKey) return; // no key — skip silently

  for (const instrument of INSTRUMENTS) {
    await fetchDailySeries(instrument);
    // Small delay between requests to be a good API citizen
    await new Promise((r) => setTimeout(r, 1500));
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function getPrice(instrument: string): number | undefined {
  return priceCache.get(instrument)?.price;
}

export function getPriceData(instrument: string): CommodityPriceData | undefined {
  return priceCache.get(instrument);
}

export function getAllPrices(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [sym, data] of priceCache) {
    out[sym] = data.price;
  }
  return out;
}

export function getAllPriceData(): Record<string, CommodityPriceData> {
  const out: Record<string, CommodityPriceData> = {};
  for (const [sym, data] of priceCache) {
    out[sym] = data;
  }
  return out;
}

export function getRegisteredSymbols(): string[] {
  return [...INSTRUMENTS];
}

/**
 * Compute the 20-period SMA for an instrument from its cached price history.
 * Returns undefined if not enough data.
 */
export function getSMA(instrument: string, period = 20): number | undefined {
  const data = priceCache.get(instrument);
  if (!data || data.priceHistory.length < period) return undefined;
  const slice = data.priceHistory.slice(-period);
  return slice.reduce((a, b) => a + b, 0) / slice.length;
}

// ─── Init ─────────────────────────────────────────────────────────────────────

export function initPriceFeed(): void {
  void pollAllInstruments(); // fire immediately
  setInterval(() => { void pollAllInstruments(); }, liveConfig.pricePollIntervalMs);
  logger.info("price_feed", {
    msg:         `Commodities price feed initialised — polling every ${liveConfig.pricePollIntervalMs}ms`,
    instruments: INSTRUMENTS.join(", "),
    hasApiKey:   !!config.alphaVantageApiKey,
  });
}

/** No-op tick kept for broadcaster.ts compatibility */
export function tick(): void {}
