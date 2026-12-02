# Staged Dip-Buy Bot — Tokenized Stocks 24h Race
[![Bounty](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)
[![Rank](https://make.fun/badge/stocks-race-24h-20261202-0400/atomicbyte2-ai/stocks-race-20261202-24h/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)
[![Reward](https://make.fun/badge/stocks-race-24h-20261202-0400/atomicbyte2-ai/stocks-race-20261202-24h/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)

A mean-reversion bot for the tokenized-stocks race (NVDAX, QQQX, SPYX, TSLAX vs USDC).
On-chain xStock prices mean-revert at the 1–2% dip scale while trend-following bleeds
the ~42 bps round-trip cost, so this bot only buys dips and sells the rebound: a $10
scout at 0.5% below the trailing 60-bar high, a second $10 scout at 0.9%, 20% of
equity at 1.5% below the trailing 120-bar high, 10% more at 2.4%, exiting the whole
position at +0.8% above its blended average entry, −2.0% below it, or after 240 bars.
Dev-window grade (official grade-local): net PnL +$3.46, 37 trades, max drawdown 0.38%.
Extra window (2026-12-01, same grader): net PnL +$7.04, 40 trades, max drawdown 0.46%.
