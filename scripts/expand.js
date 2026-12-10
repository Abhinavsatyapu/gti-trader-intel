// Research run: does adding more instruments (same class rules, no per-symbol cherry-picking) improve the book?
const fs = require("fs"), path = require("path"); const ROOT = path.join(__dirname, "..");
const G = require(path.join(ROOT, "src/engine.js")), { load } = require(path.join(ROOT, "src/data.js")); const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const CAND = { crypto: ["AVAX", "LINK", "DOGE", "ADA", "DOT", "LTC", "TRX", "BCH", "ATOM", "NEAR"],
  us_equity: ["GOOGL", "AVGO", "JPM", "V", "UNH", "XOM", "LLY", "COST", "NFLX", "CRM", "ORCL", "ADBE", "XLF", "XLE", "XLK", "XLV", "XLI"] };
const cost = { us_equity: 3, india_equity: 12, crypto: 12, fx: 1.5, futures: 4 }, VAR = { base: {}, trend200: { trend200: true }, calm: { skipHighVol: true } };
(async () => { const dir = path.join(ROOT, "data"), series = {}, errors = [];
  const all = Object.entries(cfg.universe).flatMap(([a, l]) => l.map(s => [a, s])).concat(Object.entries(CAND).flatMap(([a, l]) => l.map(s => [a, s])));
  for (const [a, s] of all) { try { const d = await load(s, a, dir); if (d.bars.length > 300) series[s] = { asset: a, bars: d.bars }; else errors.push(s + ": short history"); } catch (e) { errors.push(s + ": " + e.message); } }
  const mk = (asset, s) => { const d = series[s]; if (!d) return []; const plan = cfg.classPlan[asset]; const bench = cfg.benchmarks[asset] && series[cfg.benchmarks[asset]] ? series[cfg.benchmarks[asset]].bars : null;
    return plan.map(([st, vn]) => { const r = G.backtest(d.bars, st, { asset, filters: VAR[vn], bench }); return { symbol: s, asset, strat: st, trades: r.trades, open: r.open, enabled: true, costBps: cost[asset], lastT: d.bars[d.bars.length - 1].t }; }); };
  const cur = []; for (const [a, l] of Object.entries(cfg.universe)) if (cfg.classPlan[a]) l.forEach(s => cur.push(...mk(a, s)));
  for (const k of cfg.approved) { const [s, st] = k.split("|"); const d = series[s]; if (d) { const r = G.backtest(d.bars, st, { asset: "fx" }); cur.push({ symbol: s, asset: "fx", strat: st, trades: r.trades, open: r.open, enabled: true, costBps: 1.5, lastT: d.bars[d.bars.length - 1].t }); } }
  const start = Date.UTC(2018, 10, 9), asOf = Math.max(...Object.values(series).map(d => d.bars[d.bars.length - 1].t)), yrs = (asOf - start) / 365.25 / 864e5, mid = start + (asOf - start) / 2;
  const base = Object.assign({}, cfg.risk, { maxOpen: 999, maxPerClass: 999, startEquity: 1e5, start, asOf });
  const book = C => { const a = G.accountSim(C, base), h1 = G.accountSim(C, Object.assign({}, base, { asOf: mid })), h2 = G.accountSim(C, Object.assign({}, base, { start: mid })), cg = (n, y) => (n / 1e5) ** (1 / y) - 1;
    return { cagr: cg(a.nav, yrs), dd: a.stats.maxDD, wr: a.stats.winRate, pf: a.stats.pf, trades: a.stats.trades, h1: [cg(h1.nav, yrs / 2), h1.stats.maxDD], h2: [cg(h2.nav, yrs / 2), h2.stats.maxDD] }; };
  const perSym = {}; for (const [a, l] of Object.entries(CAND)) for (const s of l) { const C = mk(a, s); if (!C.length) continue; const T = C.flatMap(c => c.trades); perSym[s] = Object.assign({ asset: a, bars: series[s].bars.length, from: series[s].bars[0].t }, G.subMetrics(T)); }
  const addC = Object.entries(CAND).filter(([a]) => a === "crypto").flatMap(([a, l]) => l.flatMap(s => mk(a, s))), addU = Object.entries(CAND).filter(([a]) => a === "us_equity").flatMap(([a, l]) => l.flatMap(s => mk(a, s)));
  const out = { built: Date.now(), errors, books: { current: book(cur), plus_crypto: book(cur.concat(addC)), plus_us: book(cur.concat(addU)), plus_both: book(cur.concat(addC, addU)) }, perSym };
  fs.mkdirSync(path.join(ROOT, "research"), { recursive: true }); fs.writeFileSync(path.join(ROOT, "research/expand.json"), JSON.stringify(out, null, 1)); console.log(JSON.stringify(out.books, null, 1), errors);
})().catch(e => { console.error(e); process.exit(1); });
