import dotenv from "dotenv";

dotenv.config();

export const config = {
  port:         parseInt(process.env.PORT ?? "8083", 10),
  nodeEnv:      process.env.NODE_ENV ?? "development",
  paperTrading: process.env.PAPER_TRADING !== "false", // default true
  paperBalance: parseFloat(process.env.PAPER_BALANCE ?? "10000"), // USD

  // Alpha Vantage API — no default; skip polling silently if unset
  alphaVantageApiKey: process.env.ALPHAVANTAGE_API_KEY ?? "",

  // Strategy — mean reversion
  strategyEnabled:    process.env.STRATEGY_ENABLED !== "false",   // default true
  strategySizeUsd:    parseFloat(process.env.STRATEGY_SIZE_USD    ?? "500"),
  strategyLookback:   parseInt(process.env.STRATEGY_LOOKBACK      ?? "20", 10), // MA period
  strategyDeviation:  parseFloat(process.env.STRATEGY_DEVIATION   ?? "0.02"),   // 2% below MA to buy
  strategyTPAboveMA:  parseFloat(process.env.STRATEGY_TP_ABOVE_MA ?? "0.015"),  // 1.5% above MA to TP

  // Risk exits — commodities are volatile
  riskSlPct:       parseFloat(process.env.RISK_SL_PCT        ?? "0.03"),  // 3% SL below entry
  riskHardStopPct: parseFloat(process.env.RISK_HARD_STOP_PCT  ?? "0.05"), // 5% gap stop
} as const;
