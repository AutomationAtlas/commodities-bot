export interface Position {
  symbol: string;
  qty: number;
  avgCost: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  entryPrice: number;
  entryTime: string;
  peakPrice: number;
  lastNewHighTime: string;
  slPct: number;
}

export interface PortfolioSnapshot {
  balance: number;
  positions: Position[];
  totalMarketValue: number;
  unrealizedPnl: number;
  portfolioValue: number;
  realizedPnl: number;
  timestamp: string;
}

export interface RiskEvent {
  rule: string;
  message: string;
  symbol?: string;
  timestamp: string;
  tradeId?: number;
  portfolioValue?: number;
  sessionOpenValue?: number;
}

export type StrategySignal = "MEAN_REV" | "NONE";
export type StrategyAction = "BOUGHT" | "BLOCKED" | "SKIPPED";

export interface StrategyEvent {
  symbol: string;
  signal: StrategySignal;
  action: StrategyAction;
  detail: string;
  price: number;
  size?: number;
  timestamp: string;
}

export interface InstrumentState {
  signal:           StrategySignal;
  sma:              number | null;
  deviation:        number | null;  // (sma - price) / sma as fraction
  lastAction:       StrategyAction | null;
  lastActionDetail: string | null;
  lastActionAt:     string | null;
}

export interface StrategyStatus {
  enabled: boolean;
  config: {
    sizeUsd:   number;
    lookback:  number;
    deviation: number;
    tpAboveMA: number;
  };
  instruments: Record<string, InstrumentState>;
}

export interface CommodityPriceData {
  price: number;       // latest daily close
  open: number;
  high: number;
  low: number;
  timestamp: string;   // date of latest bar
  priceHistory: number[]; // last 25 daily closes (oldest first)
}

export interface TradeRecord {
  id: number;
  side: "buy" | "sell";
  symbol: string;
  qty: number;
  price: number;
  total: number;
  balanceAfter: number;
  timestamp: string;
  exitType?: string;
}

export interface StatusResponse {
  uptime: number;
  mode: string;
  halted: boolean;
  haltReason: string | null;
  sessionOpenValue: number;
  currentPortfolioValue: number;
  dailyPnl: number;
  dailyPnlPct: number;
  openPositions: number;
  riskRules: {
    MAX_POSITION_PCT: number;
    MAX_ORDER_NOTIONAL: number;
  };
  timestamp: string;
}

export interface LiveConfig {
  pricePollIntervalMs:             number;
  strategyEnabled:                 boolean;
  strategySizeUsd:                 number;
  strategyLookback:                number;
  strategyDeviation:               number;
  strategyTPAboveMA:               number;
  riskMaxPositions:                number;
  riskDailyLossCapPct:             number;
  riskConsecutiveLossPause:        number;
  riskConsecutiveLossPauseMinutes: number;
  riskCooldownAfterStopMin:        number;
  riskMaxEntriesPerInstrument:     number;
  riskHardStopPct:                 number;
  riskSlPct:                       number;
}
