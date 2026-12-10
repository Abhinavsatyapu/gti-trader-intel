# GTI — Global Trader Intelligence

Turns the publicly documented rules of top traders into tested strategies, chooses which ones to run on each instrument, runs them on a schedule and publishes an institutional-style dashboard.

**Pipeline (runs automatically 3× a day on GitHub Actions):**
market data → strategy validation (in-sample / out-of-sample, ±20% parameter sensitivity, Monte Carlo, by regime) → fixed refinements kept only if they help out-of-sample → per-instrument selection → strategy book with portfolio risk limits → dashboard (GitHub Pages).

| Folder | What |
|---|---|
| `src/research.js` | Trader directory, rulebooks, evidence labels (DISCLOSED / SECONDARY / INFERRED) and sources |
| `src/engine.js` | Indicators, strategies, backtester (no look-ahead, worst-case fills), validation, regimes, book simulation, go-live gate |
| `src/data.js` | Alpha Vantage (US, India BSE, FX), Binance → Coinbase fallback (crypto); cached in `data/` |
| `scripts/runner.js` | The automation run; `--demo` uses synthetic data |
| `config.json` | Universe, risk limits, **approved** strategies, broker settings |
| `docs/` | Built dashboard (`index.html` + `data.json`) |

## Setup
1. Repo → Settings → Secrets → Actions → add `ALPHAVANTAGE_API_KEY`.
2. Settings → Pages → Source: **GitHub Actions** (needs a public repo on the free plan).
3. Actions → *GTI automation* → **Run workflow**. The dashboard appears at the Pages URL.

## Approving strategies
Strategy Lab shows the proposed picks per instrument. Tick the ones to run → **Copy approval list** → put it in `config.json` → `"approved"`. The strategy book's track record starts from the first run after approval.

## Risk limits (config.json → risk)
0.5% of NAV risked per trade · max 8 positions · max 3 per asset class · 2% daily loss limit · kill switch at 10% drawdown.

## Real money
Locked. `liveReadiness` requires ≥60 days and ≥30 closed trades on the strategy book, PF ≥ 1.2, DD ≤ 10%, a connected and tested broker adapter, and owner approval. No broker adapter is included yet.

## Known limits
- Daily bars only. Strategies that enter and exit inside one day (Williams volatility breakout, opening-range breakouts) are marked **INTRA** until intraday history is added.
- Futures are tested through ETF proxies (GLD, SLV, USO, UNG, TLT); roll costs aren't modelled.
- Options strategies need historical chains (not wired yet).
- Single-position-per-instrument; Turtle pyramiding (up to 4 units) is not modelled.
