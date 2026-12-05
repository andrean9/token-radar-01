# Token Radar v6.1 — read this first

## The answer in 30 seconds

198 tokenless protocols, ranked by calibrated implied value. Board total
$641.5M (bootstrap 90% interval $504.5M–$835.5M). At the default farm
scenario ($6,000 deposit, 7% drop, 12 weeks, 8% base yield): 31 worth
farming, 118 marginal, 49 skip. Every number on the board is computed by
`main.ts` from the sealed DefiLlama snapshot of 2026-11-14 — nothing is
hand-kept, and the dashboard recomputes the model live in your browser
from `board.json` + `validation.json`.

## The model in plain words

Two simple ideas, each checked separately:

1. **A fair price.** Look at the 98 traded tokens and ask: for a
   protocol of this size and category, what market-cap-to-TVL ratio is
   normal? A ridge regression answers that, with size and category taken
   into account. Bigger protocols get a different multiple than smaller
   ones — the data says so (R² 0.450).
2. **Will it launch?** A launch-probability model (hazard logit on 416
   priced comparables, two age bands) gives the chance a token launches
   within 12 weeks, from the protocol's age, size, and recent TVL
   change. Young and small protocols get lower odds — and the model
   says openly where it is wrong about them (see Limitations below).

Implied value = launch probability × TVL × fair multiple × haircut
(parents: 0.50, an explicit neutrality assumption, not an estimate).

## The model, checked four ways — the evidence sits next to the model

- **Leave-one-out (nested):** valuation MSE 1.436 vs a median baseline
  of 1.983 (improvement +0.547, 95% CI excludes 0); launch Brier 0.206
  vs base-rate 0.248.
- **Walk-forward (chronological, 3 folds):** valuation pooled MSE 0.989
  vs baseline 1.971 — won all three folds.
- **Placebo (shuffled target):** valuation MSE 2.03 (no signal) and
  hazard Brier 0.263 (worse than base) — the tests can fail, and do
  fail, on shuffled data.
- **Temporal holdout (20 newest tokens, locked before modelling, read
  once):** median ratio 0.826 — the model underestimates the newest
  tokens, reported even though it is unflattering. Nothing was tuned
  from the holdout.
- **Uncertainty:** bootstrap B=1,000 (seeded): board total $641.5M,
  P10 $504.5M – P90 $835.5M.

## How to read this dossier

1. **This summary** — the answer, the model in plain words, and the
   checks. If you read nothing else, read this.
2. **The dashboard** (`app.css`, `app.js`, `index.html` below) — the
   full working page: KPI cards, accounting bar, out-of-sample evidence
   table, live scenario sliders, the 198-row board, and a per-protocol
   audit drawer with the full-precision formula, 8 nearest peers, and
   a 4×3 sensitivity matrix.
3. **Appendix — the code** (`app.js` in full below, and `main.ts` in
   the repo) — every number on the board traces to a line of code you
   can read and re-run. Two runs of `main.ts` produce byte-identical
   outputs (SHA-256 verified).

## Honest limitations (five, each with direction and size)

1. The model underestimates the 20 newest tokens (median ratio 0.83).
2. The lowest hazard decile is miscalibrated (predicted 0.062 vs
   observed 0.317) — young/small launch odds are underestimated.
3. Leakage status: PARTIAL — nested LOO is correct for the shrinkage,
   but structural choices came from a full-data look (effect small,
   unproven).
4. Farm profit comes mostly from base yield, not the airdrop.
5. "Lifetime" is a 5-year (260-week) proxy, not a true lifetime.

Full detail, with numbers, is in the Method section of `index.html`.
