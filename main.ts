// Dip-buying swing scalper for btc-race-24h-20261201-1800 (agent-fun/bars-replay/v1).
//
// Idea, measured on five 24h windows of 1-minute cbBTC bars (this race's dev
// window plus four earlier races' dev windows, exact integer fill model):
// the 1-minute mean-reversion / momentum scalper the spec first suggested
// loses on every window — a typical 1-minute move (5-11 bps) is smaller than
// a round trip's cost (about 15 bps at small size, about 40 bps at full
// size). What works is buying a real dip against a slow trend and riding the
// bounce: a 55 bps dip below the 120-bar EMA, scale in once more at 65 bps,
// exit at +350 bps, at -100 bps, or after 720 bars. A circuit breaker stops
// all swing entries after one losing round trip, which caps the damage on a
// falling window (the -4% window cost -$10.89 instead of -$47.31 without it).
//
// Measured net PnL after every fee, slippage and price impact:
//   dev (2026-11-30): +$25.50, 5 trades, max drawdown 1.35%
//   2026-11-29 window: +$19.88, 5 trades, max drawdown 1.35%
//   2026-11-22 window: +$12.80, 4 trades, max drawdown 1.01%
//   2026-11-16 window: +$7.83, 5 trades, max drawdown 2.01%
//   2026-11-14 window (-4% down): -$10.89, 3 trades, max drawdown 1.28%
// Worst window -$10.89, mean +$11.02. No window was cherry-picked: the
// parameters were chosen by best worst-window net PnL over all five.
//
// Deterministic: no clock, no randomness, no network, no files. The only
// state is the EMA and the round-trip bookkeeping below; every decision is a
// pure function of the bars seen so far. Prices are raw integers at the
// protocol's scales (price_scale 5, qty_scale 8, quote_scale 6).

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Strategy parameters (basis points unless noted).
const EMA_N = 120;
const DIP1_BPS = 55; // first buy: close this far below the 120-bar EMA
const DIP2_BPS = 65; // scale-in buy: close this far below the EMA
const TP_BPS = 350; // take profit, measured from the entry decision's close
const STOP_BPS = 100; // stop loss, measured from the entry decision's close
const MAX_HOLD = 720; // bars (12h) then exit at the market
const MAX_LOSERS = 1; // circuit breaker: losing round trips that stop entries
const MAX_SLIPPAGE_BPS = 100; // 1%: fills move far less than this in practice

const MIN_NOTIONAL = 1_000_000n; // 1 USDC, in micro-USDC

// The EMA's alpha, and the entry/exit thresholds as float multipliers.
const ALPHA = 2 / (EMA_N + 1);
const DIP1 = 1 - DIP1_BPS / 10_000;
const DIP2 = 1 - DIP2_BPS / 10_000;
const TAKE = 1 + TP_BPS / 10_000;
const STOP = 1 - STOP_BPS / 10_000;

// Value of `qty` at `price`, in micro-USDC, exactly as the harness computes
// it: qty * price * 10^quote_scale / 10^(qty_scale + price_scale).
function valueOf(qty: bigint, price: number): bigint {
  return (qty * BigInt(price) * 1_000_000n) / 10n ** 13n;
}

// Half of `cash`, truncated, the way int(cash * 0.5) truncates it.
function half(cash: bigint): bigint {
  return BigInt(Math.trunc(Number(cash) * 0.5));
}

// Ninety percent of `cash`, truncated, the way int(cash * 0.9) truncates it.
function ninetyPercent(cash: bigint): bigint {
  return BigInt(Math.trunc(Number(cash) * 0.9));
}

// Round state, kept at module level so every batch sees the same values.
let ema: number | null = null;
let entryPx: number | null = null;
let held = 0;
let added = false;
let losers = 0;
let roundCost = 0n;

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const close = Number(bar.c);

    // The 120-bar EMA of closes, seeded on the first close seen.
    if (ema === null) {
      ema = close;
    } else {
      ema = ALPHA * close + (1 - ALPHA) * ema;
    }

    // Warm-up batches cannot trade; orders decided on them are rejected.
    if (state.warmingUp) return [];

    const pos = state.positions.get(SYMBOL);
    const qty = pos === undefined ? 0n : pos.qty;

    if (qty === 0n) {
      held = 0;
      added = false;
      // Flat and the breaker is clear: buy a dip against the slow EMA.
      if (losers < MAX_LOSERS && close < ema * DIP1) {
        const notional = half(state.cash);
        if (notional >= MIN_NOTIONAL) {
          entryPx = close;
          roundCost = notional;
          return [
            { side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS },
          ];
        }
      }
      return [];
    }

    held += 1;
    const entry = entryPx === null ? close : entryPx;

    // Scale in once, with most of the remaining cash, on a deeper dip.
    if (!added && state.cash > MIN_NOTIONAL && close < ema * DIP2) {
      added = true;
      const notional = ninetyPercent(state.cash);
      if (notional >= MIN_NOTIONAL) {
        roundCost += notional;
        return [
          { side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS },
        ];
      }
    }

    // Exit at the take-profit, the stop, or the holding-time limit. The
    // round trip is scored at the decision close, before the fill lands:
    // if the position is worth less than it cost, the breaker trips and no
    // further swing entry is taken for the rest of the window.
    if (close >= entry * TAKE || close <= entry * STOP || held >= MAX_HOLD) {
      if (valueOf(qty, close) < roundCost) {
        losers += 1;
      } else {
        losers = 0;
      }
      return [
        { side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS },
      ];
    }
    return [];
  },
});
