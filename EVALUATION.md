# Reserve Relay evaluation

The published sample contains 128,058 events over roughly 403,000 slots. All tuning used this sample. The final six-hour market is unseen.

## Development runs

The official process driver ran each committed strategy twice. PnL and doubled-fee PnL are in SOL.

| Revision | Net PnL | Fills | Mints | Trips | Max drawdown | 2× fees | Guardrails |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `e64cf9e` immediate ladder | −4.030495 | 706 | 169 | 310 | 43.82% | −5.165845 | Met |
| `2722b87` confirmation at +7 SOL | +16.717356 | 342 | 58 | 58 | 21.27% | +14.149287 | Met |
| `09c979b` selected strategy | +26.246933 | 497 | 63 | 64 | 21.31% | +22.590848 | Met |

The selected strategy reproduced byte for byte. All 63 coins qualified. Seven orders were rejected and 15 failed. Only 15.625% of round trips were profitable. Three coins accounted for 60% of the gains, leaving +3.48 SOL without them.

## Stress test

The official `--stress 10 --stress-jobs 2` run on `09c979b` reported a median of −4.33 SOL, p10 of −4.67 SOL and p90 of −0.89 SOL. All ten rebuilt windows lost money. The worst ended with about 5.33 SOL of the initial 10 SOL. The dev result depends heavily on sustained runs in particular coins. The split tests preserve those runs and give a much more favorable picture than the rebuilt windows. Profitability in the final is highly uncertain.

## Parameter search

I ran 443 trials across successive strategy versions using the kit's TypeScript simulator and dev events. The simulator and official grades differed, so I used simulator results to compare settings and the process driver for reported grades.

Immediate scaling and buying pullbacks often exhausted the drawdown budget. Waiting for a broad group of buyers and then requiring additional reserve growth improved results. With 40 buyers in a 25-slot window and a 34% target, confirmation at 5, 8 and 11 SOL returned +19.47, +16.91 and +17.01 SOL respectively. I also compared 15, 40 and 65 layers and exit multiples of 2 and 3.5. Longer ladders stopped helping once cash or position limits bound the trade.

The selected setup starts at 3.5% of equity, scales toward 42% after another 5 SOL of real reserves, and allows 45 filled buys per position. It targets a 2.8× liquidation value and also sells on reserve retracement, low remaining token inventory, a stall or a loss. Before shortening the cooldown after participation trades, confirmation at 3, 5 and 7 SOL returned +24.44, +26.17 and +24.64 SOL. The bot budgets against 52% of peak marked equity, but a fast reversal between decisions can still breach the drawdown limit.

## Time splits

I reset capital and state at each equal slot interval, retained only coins created in that interval and flattened at its end. The chosen bot made +8.103 and +16.095 SOL in the two halves with 20.7% and 24.1% maximum drawdown. These are in-sample checks.

Eight shorter intervals of about 50,380 slots returned +7.065, −1.265, +1.923, −0.741, +4.884, −0.688, +8.904 and +0.595 SOL. All eight closed qualifying trades on 23–28 distinct coins. The bot targets 22 through paced 0.011 SOL trades. Qualification still depends on enough mints having sufficient reserves and orders filling before the end.
