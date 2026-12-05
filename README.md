# token-radar-01 — v6.1

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/andrean9/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/andrean9/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

The best token launch radar: a program that ranks pre-token protocols by
implied value and tells you how to farm each one — from a sealed snapshot
of the protocol universe.

Bounty: https://make.fun/bounty/token-radar-01

## What it does

`main.ts` (Node 22, standard library only) reads the sealed snapshot,
builds a MECE cohort ledger of 758 protocols, fits a two-stage model
(ridge valuation + discrete-time hazard), validates it (nested LOO,
walk-forward, placebo, ablation, temporal holdout), bootstraps the board
(B=1,000, seeded), runs a realism-adjusted farm simulator (dilution +
FarmRisk + verdicts + farm steps), and writes `board.json`,
`validation.json`, and `dossier.json` (makefun/dossier/v1).

- **198 ranked protocols** (40 watchlist + 138 early + 20 parent),
  board total $641.5M (P10 $504.5M / P90 $835.5M).
- **Farm verdicts:** 31 FARM / 118 MARGINAL / 49 SKIP.
- **Validation:** LOO MSE 1.436 vs median baseline 1.983; walk-forward
  wins all 3 folds; placebo clean; bootstrap B=1,000.
- **Dashboard** (`dashboard/`): glass-box UI — 6 KPIs, 758-protocol
  accounting, live integrity strip, out-of-sample evidence table,
  scenario sliders, sortable 198-row board, per-protocol audit drawer.
- **Deterministic:** two runs byte-identical; the program never deletes
  its output directory.

## Run it

```sh
node main.ts --input input/snapshot.json
```

Outputs go to `MAKEFUN_OUTPUT_DIR` (default `./out`): `board.json`,
`validation.json`, `dossier.json`, plus copies of `dashboard/` and
`screenshots/`.

## License

MIT — see [LICENSE](LICENSE).
