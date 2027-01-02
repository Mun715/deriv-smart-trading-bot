# Strategy research plan

Status: research only. This plan does not authorise paper trading, live trading, account login, contract purchase, or production deployment.

## Current evidence

The first 5,000-tick R_10 run produced 7 training trades (14.29% wins, -9.5287 R) and 2 out-of-sample trades (0% wins, -2.3997 R). This is a very small trade sample and is not evidence of a reliable edge. Keep the current strategy as a baseline, not as a candidate for deployment.

The research page now displays training and out-of-sample trade histories separately. Review both lists when interpreting a run.

## Research tracks (do not combine until independently evaluated)

1. Trend continuation: retain the current directional-efficiency and momentum-confirmation strategy as the baseline.
2. Mean reversion: test only after defining an objective extreme/deviation rule and a regime filter. Do not assume a reversal must follow a large move.
3. Range breakout: treat this as a separate market family and evaluate only on Range Break indices, using range boundaries and breakout confirmation. Do not transfer conclusions to R_10.
4. No-trade/regime filter: measure whether avoiding unstable or ambiguous periods improves risk-adjusted outcomes, including the opportunity cost of fewer trades.

Deriv's own synthetic-indices page says most synthetic indices may not be well suited to conventional technical indicators because observed historical patterns can be coincidental; it identifies Range Break indices as a special case where channel analysis may be useful:
https://deriv.com/markets/derived-indices/synthetic-indices

## Data and validation rules

- Fetch and retain timestamped data separately for each symbol. Never combine symbols into one series.
- Record the actual number of ticks returned; the API may return fewer than requested and may require pagination:
  https://developers.deriv.com/docs/data/ticks-history/
- Use chronological training, validation and final untouched test periods. Do not tune thresholds on the final test period.
- Repeat walk-forward evaluation over multiple non-overlapping time windows and, where appropriate, multiple symbols.
- Record every experiment and parameter set, including failed runs. Avoid selecting a winner from a large number of unreported experiments.
- Compare each candidate against simple baselines, including no-trade and direction-randomised controls, before considering more complex indicators.
- Report trade count, win rate, average R, expectancy, profit factor, maximum drawdown, worst losing streak, holding time, and results by market regime. Report uncertainty and sample size; never infer an edge from a handful of trades.
- Include realistic costs and execution assumptions before interpreting any result as a possible contract return.

Backtest overfitting is a known risk: selecting a strategy because it performed best in historical simulations can produce poor unseen performance. See:
https://papers.ssrn.com/sol3/papers.cfm?abstract_id=2326253

## Contract economics gate

The current R-multiple replay is a price-path diagnostic only. It is not Deriv contract profit or loss. Before monetary paper simulation, specify one exact contract family, direction, duration, stake basis, quote/payout inputs, expiry/settlement rule, and any available early-close valuation. Use documented quote fields and validate the simulator against known example responses. Never infer a contract payout from price movement alone.

Deriv's API documentation describes contract proposals and their quote/payout fields:
https://developers.deriv.com/docs/trading/proposal/
https://developers.deriv.com/comparison/proposal/

No buy, sell, or account-authorisation endpoint is needed for this research stage.

## Safety gates

- Live emergency stop remains ON.
- Live trading remains disabled.
- Paper trading remains disabled until the contract-economics model and safety tests are independently reviewed.
- Research work stays on this draft branch. Do not merge or deploy production without separate explicit approval.
