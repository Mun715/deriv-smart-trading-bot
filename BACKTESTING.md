# Historical tick backtesting (research only)

This repository now includes a standalone replay engine:

- `strategy-engine.js`: signal and exit decisions.
- `backtest-engine.js`: chronological tick replay and walk-forward reporting.
- `backtest-engine.test.cjs`: parser, chronology, replay and split tests.

## Input data

Provide a UTF-8 CSV with exactly this header:

```csv
timestamp,price
2027-01-01T00:00:00.000Z,100.25
2027-01-01T00:00:01.000Z,100.50
2027-01-01T00:00:02.000Z,100.40
```

Timestamps may be ISO-8601 strings or positive Unix timestamps in milliseconds. Prices must be positive finite numbers. Rows must be strictly chronological; duplicate and out-of-order timestamps are rejected. Use one symbol and one consistent tick stream per file. Do not mix symbols or timeframes.

## Running tests

```sh
npm test
```

## Research interpretation

The replay uses only observations available at each decision point. It enters on the next observed tick after a signal, preventing same-tick look-ahead. It does not overlap positions, and it does not force-close an unfinished final position. Walk-forward mode splits the data chronologically; the later segment is reported separately as out-of-sample data.

Results are expressed as price movement and R multiples, not dollars. They do **not** represent Deriv contract profit or loss. This replay currently excludes contract payout, contract type, spread, fees, slippage, quote latency, rejected trades and real execution behaviour. Do not convert R multiples into paper balance or use these results to authorise live trading.

The strategy thresholds are research defaults, not tuned or proven profitable. Do not tune against the out-of-sample segment. A meaningful evaluation needs sufficiently large, representative historical samples across different market conditions and multiple symbols, with realistic contract-specific settlement and execution assumptions added separately.

No trading API or order-placement functionality is included in these research modules.

## Public historical tick downloader

The research page can request a forward window by providing an ISO-8601 UTC timestamp (with `Z`) in its “Only retrieve ticks strictly after” field. The downloader sends read-only public `ticks_history` requests with `start` fixed at the next whole Unix second and `end: "latest"`. If the API caps a response, it paginates backwards by moving the `end` boundary earlier while preserving the same `start` boundary, then sorts and de-duplicates the collected observations. Every returned tick is filtered again so its timestamp is strictly later than the requested cutoff. The page displays the actual returned UTC range and its overlap audit warning. If fewer than the requested number of ticks are available after the cutoff, the page reports the actual number returned; it does not pad or silently reuse older ticks.

The downloader remains unauthenticated and read-only. This feature does not access accounts or place trades.
