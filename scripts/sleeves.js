// Research: multi-sleeve book. Compares combinations at the SAME max drawdown, with split-half checks and sleeve correlations.
const fs = require("fs"), path = require("path"); const ROOT = path.join(__dirname, "..");
const G = require(path.join(ROOT, "src/engine.js")), { load, funding } = require(path.join(ROOT, "src/data.js")); const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const cost = { us_equity: 3, india_equity: 12, crypto: 12, fx: 1.5, futures: 4, carry: 0 }, VAR = { base: {}, trend200: { trend200: true }, calm: { skipHighVol: true } };
const MR = [["SPY", "us_equity"], ["QQQ", "us_equity"], ["IWM", "us_equity"], ["NIFTYBEES.NS", "india_equity"], ["TLT", "futures"], ["GLD", "futures"]];
const CARRY = ["BTC", "ETH", "SOL", "XRP", "BNB"];
(async () => { const dir = path.join(ROOT, "data"), S = {}, F = {}, errors = [];
  for (const [a, l] of Object.entries(cfg.universe)) for (const s of l) { try { S[s] = { asset: a, bars: (await load(s, a, dir)).bars }; } catch (e) { errors.push(s + " " + e.message); } }
  for (const c of CARRY) { try { F[c] = await funding(c, dir); } catch (e) { errors.push("funding " + c + " " + e.message); } }
  const cand = (s, a, st, vn, tag) => { const d = S[s]; if (!d) return null; const bench = cfg.benchmarks[a] && S[cfg.benchmarks[a]] ? S[cfg.benchmarks[a]].bars : null;
    const r = G.backtest(d.bars, st, { asset: a, filters: VAR[vn] || {}, bench }); return { symbol: s, asset: a, strat: st, sleeve: tag, trades: r.trades, open: r.open, enabled: true, costBps: cost[a], lastT: d.bars[d.bars.length - 1].t }; };
  const trend = []; for (const [a, l] of Object.entries(cfg.classPlan)) for (const [st, vn] of l) for (const s of cfg.universe[a]) { const c = cand(s, a, st, vn, "trend"); if (c) trend.push(c); }
  for (const k of cfg.approved) { const [s, st] = k.split("|"); const c = cand(s, "fx", st, "base", "trend"); if (c) trend.push(c); }
  const mr = MR.map(([s, a]) => cand(s, a, "rsi2", "base", "meanrev")).filter(Boolean).map(c => Object.assign(c, { asset: "meanrev" }));
  const carry = Object.entries(F).map(([c, f]) => { const x = G.carryTrades(f); return { symbol: c + "-CARRY", asset: "carry", strat: "carry", sleeve: "carry", trades: x.trades, open: x.open, enabled: true, costBps: 0, lastT: f[f.length - 1].t }; });
  const start = Date.UTC(2019, 9, 1), asOf = Math.max(...Object.values(S).map(d => d.bars[d.bars.length - 1].t)), yrs = (asOf - start) / 365.25 / 864e5, mid = start + (asOf - start) / 2;
  const R0 = cfg.risk.riskByClass; const caps = Object.assign({}, cfg.risk.notionalCap, { carry: 0.3, meanrev: 0.25 });
  const mkRisk = (k, extra = {}) => Object.assign({}, cfg.risk, { maxOpen: 999, maxPerClass: 999, startEquity: 1e5, start, asOf, stackStrategies: true, notionalCap: caps,
    riskByClass: Object.assign(Object.fromEntries(Object.entries(R0).map(([c, v]) => [c, v * k])), { meanrev: 0.01 * k, carry: 0.015 }) }, extra);
  const cg = (n, y) => (n / 1e5) ** (1 / y) - 1;
  const book = (C, k, extra) => { const a = G.accountSim(C, mkRisk(k, extra)), h1 = G.accountSim(C, mkRisk(k, Object.assign({ asOf: mid }, extra))), h2 = G.accountSim(C, mkRisk(k, Object.assign({ start: mid }, extra)));
    const yr = {}; let e = 1e5; for (const t of [...a.closed].sort((x, y) => x.t1 - y.t1)) { const y = new Date(t.t1).getUTCFullYear(); yr[y] = yr[y] || { s: e, p: 0 }; yr[y].p += t.pnl; e += t.pnl; }
    const mo = {}; for (const t of a.closed) { const m = new Date(t.t1).toISOString().slice(0, 7); (mo[t.sym.includes("CARRY") ? "carry" : t.asset === "meanrev" ? "meanrev" : "trend"] ||= {})[m] = ((mo[t.sym.includes("CARRY") ? "carry" : t.asset === "meanrev" ? "meanrev" : "trend"] || {})[m] || 0) + t.pnl; }
    return { k, cagr: cg(a.nav, yrs), dd: a.stats.maxDD, wr: a.stats.winRate, pf: a.stats.pf, trades: a.stats.trades, h1: [cg(h1.nav, yrs / 2), h1.stats.maxDD], h2: [cg(h2.nav, yrs / 2), h2.stats.maxDD], years: Object.fromEntries(Object.entries(yr).map(([y, v]) => [y, v.p / v.s])), mo }; };
  // find the risk scale that matches a target drawdown
  const atDD = (C, target, extra) => { let lo = 0.2, hi = 3, best = null; for (let it = 0; it < 14; it++) { const k = (lo + hi) / 2, b = book(C, k, extra); if (b.dd > target) hi = k; else { lo = k; best = b; } } return best || book(C, lo, extra); };
  const base = book(trend, 1), target = base.dd;
  const scen = { "Trend only (current)": [trend, {}], "Trend + vol targeting": [trend, { volTarget: true }], "Trend + mean-reversion": [trend.concat(mr), {}], "Trend + carry": [trend.concat(carry), {}],
    "Trend + MR + carry": [trend.concat(mr, carry), {}], "All + vol targeting": [trend.concat(mr, carry), { volTarget: true }] };
  const out = { built: Date.now(), errors, period: [start, asOf], targetDD: target, sameRisk: {}, sameDD: {}, sleeveOnly: {} };
  for (const [n, [C, x]] of Object.entries(scen)) { out.sameRisk[n] = book(C, 1, x); out.sameDD[n] = atDD(C, target, x); console.log(n.padEnd(26), "same risk", (out.sameRisk[n].cagr * 100).toFixed(1) + "%/" + (out.sameRisk[n].dd * 100).toFixed(1) + "%", "| at", (target * 100).toFixed(1) + "% DD:", (out.sameDD[n].cagr * 100).toFixed(1) + "% (risk x" + out.sameDD[n].k.toFixed(2) + ")", "h2", (out.sameDD[n].h2[0] * 100).toFixed(0) + "%/" + (out.sameDD[n].h2[1] * 100).toFixed(0) + "%"); }
  out.sleeveOnly.meanrev = book(mr, 1); out.sleeveOnly.carry = book(carry, 1);
  // monthly correlation between sleeves (all-sleeve book)
  const all = out.sameRisk["Trend + MR + carry"].mo, ms = [...new Set(Object.values(all).flatMap(o => Object.keys(o)))].sort(), v = k => ms.map(m => (all[k] || {})[m] || 0);
  const corr = (x, y) => { const n = x.length, mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n; let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; c += (y[i] - my) ** 2; } return a / Math.sqrt(b * c); };
  out.corr = { trend_meanrev: corr(v("trend"), v("meanrev")), trend_carry: corr(v("trend"), v("carry")), meanrev_carry: corr(v("meanrev"), v("carry")) };
  for (const b of [out.sameRisk, out.sameDD]) for (const x of Object.values(b)) delete x.mo;
  console.log("sleeves alone:", JSON.stringify({ mr: [out.sleeveOnly.meanrev.cagr, out.sleeveOnly.meanrev.dd], carry: [out.sleeveOnly.carry.cagr, out.sleeveOnly.carry.dd] }), "corr", JSON.stringify(out.corr), errors);
  delete out.sleeveOnly.meanrev.mo; delete out.sleeveOnly.carry.mo;
  fs.mkdirSync(path.join(ROOT, "research"), { recursive: true }); fs.writeFileSync(path.join(ROOT, "research/sleeves.json"), JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
