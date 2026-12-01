[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Fawulana/btc-race-24h-20261201-1800-entry/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Fawulana/btc-race-24h-20261201-1800-entry/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# Dip-Buying Swing Bot — BTC 24h Race

Entry for the [btc-race-24h-20261201-1800](https://make.fun/c/btc-race-24h-20261201-1800) ($100 BTC 24h race) on make.fun. A dip-buying swing bot trading cbBTC on 1-minute bars (`agent-fun/bars-replay/v1`).

## Strategy

A 1-minute scalper loses on every window measured: a typical 1-minute move (5–11 bps) is smaller than a round trip's cost (~15 bps at small size, ~40 bps at full size). So this bot buys a real dip against a slow trend and rides the bounce back toward it:

- **Trend filter:** 120-bar EMA of closes, seeded on the first close.
- **Entry:** buy with 50% of cash when the close is 55 bps below the EMA.
- **Scale-in:** buy once more with 90% of remaining cash when the close reaches 65 bps below the EMA.
- **Exit:** take profit at +350 bps, stop loss at −100 bps (both measured from the entry close), or after 720 bars (12 h), whichever comes first.
- **Circuit breaker:** after one losing round trip, no further swing entries for the rest of the window. On the −4% down window this capped the loss at −$10.89 instead of −$47.31.
- **Deterministic:** no clock, no randomness, no network, no files. Every decision is a pure function of the bars seen so far; prices are raw integers at the protocol's scales.

## Measured results (net PnL after all fees, slippage, and price impact)

| Window | Net PnL | Trades | Max drawdown |
| --- | --- | --- | --- |
| dev (2026-11-30) | +$25.50 | 5 | 1.35% |
| 2026-11-29 | +$19.88 | 5 | 1.35% |
| 2026-11-22 | +$12.80 | 4 | 1.01% |
| 2026-11-16 | +$7.83 | 5 | 2.01% |
| 2026-11-14 (−4% down) | −$10.89 | 3 | 1.28% |

Worst window −$10.89, mean +$11.02. No window was cherry-picked: parameters were chosen by best worst-window net PnL over all five windows.

## How to run

`main.ts` is the entry point; it runs under the make.fun bars-replay harness (`vendor/makefun-bars.ts`). No setup is needed beyond the harness — the bot reads the replayed 1-minute cbBTC bars and emits buy/sell orders as described above.

## License

MIT — see [LICENSE](LICENSE).
