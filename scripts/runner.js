// Automation runner: data -> validation -> refinement -> per-instrument selection -> account simulation -> dashboard build.
// Usage: node scripts/runner.js            (real data; needs ALPHAVANTAGE_API_KEY for stocks/FX/India)
//        node scripts/runner.js --demo     (synthetic data, for testing the pipeline only)
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, ".."); const G = require(path.join(ROOT, "src/engine.js")); const R = require(path.join(ROOT, "src/research.js"));
const DEMO = process.argv.includes("--demo");
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const stateF = path.join(ROOT, "state.json"); let state = {}; try { state = JSON.parse(fs.readFileSync(stateF, "utf8")); } catch (e) {}
// Hybrid encryption: fresh AES-256-GCM key per build, wrapped with the RSA public key in auth.json.
// Only someone who knows the login can unseal the RSA private key in the browser. No secret is needed in CI.
async function seal(text) { const { webcrypto: C } = require("crypto"), S = C.subtle; const auth = JSON.parse(fs.readFileSync(path.join(ROOT, "auth.json"), "utf8"));
  const pub = await S.importKey("spki", Buffer.from(auth.publicKey, "base64"), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["wrapKey"]);
  const k = await S.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]); const iv = C.getRandomValues(new Uint8Array(12));
  const ct = await S.encrypt({ name: "AES-GCM", iv }, k, Buffer.from(require("zlib").gzipSync(Buffer.from(text))));
  const wk = await S.wrapKey("raw", k, pub, { name: "RSA-OAEP" });
  return JSON.stringify({ v: 1, gz: 1, iv: Buffer.from(iv).toString("base64"), key: Buffer.from(wk).toString("base64"), ct: Buffer.from(ct).toString("base64") }); }
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function getBars(sym, asset) {
  if (DEMO) { const { synth } = require(path.join(ROOT, "test/synth.js")); let h = 0; for (const ch of sym) h = (h * 31 + ch.charCodeAt(0)) % 99991;
    const b = synth(2600, h + 11, asset === "crypto" ? 20000 : asset === "fx" ? 1.1 : 100); const shift = Date.now() - 864e5 - b[b.length - 1].t; return { sym, asset, source: "synthetic", bars: b.map(x => Object.assign({}, x, { t: x.t + shift })) }; }
  return require(path.join(ROOT, "src/data.js")).load(sym, asset, path.join(ROOT, "data"));
}
const stratMeta = id => R.strategies.find(s => s.engineId === id);
const compatOf = (id, asset) => { const m = stratMeta(id); const v = m && m.compat && m.compat[asset]; return v && !/^no/.test(v) ? v : null; };
const trim = t => ({ t0: t.t0, t1: t.t1, side: t.side, entry: t.entry, entry0: t.entry0, units: t.units, exit: t.exit, stop0: t.stop0, R: t.R, why: t.why, regime: t.regime });

(async () => {
  const results = [], errors = [], series = {};
  for (const [asset, syms] of Object.entries(cfg.universe)) for (const sym of syms) {
    try { const d = await getBars(sym, asset); if (!d.bars || d.bars.length < 300) throw new Error("not enough history (" + (d.bars ? d.bars.length : 0) + " bars)"); series[sym] = d; log("data", sym, d.bars.length, d.source, d.stale ? "(STALE: " + d.error + ")" : ""); }
    catch (e) { errors.push({ sym, asset, error: String(e.message || e) }); log("ERROR", sym, e.message); }
  }
  for (const [sym, d] of Object.entries(series)) {
    const asset = d.asset, bars = d.bars, regs = G.regimes(bars); const benchSym = cfg.benchmarks[asset]; const bench = benchSym && series[benchSym] && benchSym !== sym ? series[benchSym].bars : null;
    const rows = [];
    for (const id of Object.keys(G.STRATS)) { const compat = compatOf(id, asset); if (!compat) continue;
      const meta = stratMeta(id); const opts = { asset, regimes: regs, bench, regimeTags: meta ? meta.regime : [] };
      const v = G.validate(bars, id, opts);
      if (v.verdict === "NEEDS_INTRADAY") { rows.push({ strat: id, name: G.STRATS[id].name, compat, verdict: v.verdict, reasons: v.reasons }); continue; }
      const rf = G.refine(bars, id, opts); const run = rf.chosenRun; const chosen = rf.variants.find(x => x.id === rf.chosen);
      // the verdict is re-checked on the chosen variant so a refinement can't sneak a failed strategy through
      const verdict = rf.chosen === "base" ? v.verdict : (chosen.all.trades >= 30 && chosen.all.profitFactor > 1.2 && chosen.oos.trades >= 10 && chosen.oos.profitFactor > 1.05 && chosen.all.maxDD < 0.35 && v.verdict !== "FAILED" ? "VALIDATED" : v.verdict);
      rows.push({ strat: id, name: G.STRATS[id].name, compat, verdict, reasons: v.reasons, metrics: v.base.metrics, is: v.is, oos: v.oos, mc: v.mc, sens: v.sens, regimeStats: v.regimeStats,
        refinement: { chosen: rf.chosen, variants: rf.variants }, chosenAll: chosen.all, chosenOOS: chosen.oos,
        trades: run.trades.map(trim), open: run.open ? { t0: run.open.t0, side: run.open.side, entry: run.open.entry, entry0: run.open.entry0, units: run.open.units, stop: run.open.stop, stop0: run.open.stop0, target: run.open.target, mark: run.open.mark, prevMark: run.open.prevMark, R: run.open.R } : null,
        pending: run.pending ? run.pending.map(o => ({ side: o.side, type: o.type, price: o.price != null ? o.price : null, offset: o.offset || null })) : null,
        curve: run.curve.filter((_, k) => k % 5 === 0).map(c => [c.t, Math.round(c.eq)]) });
    }
    // Class plan: the same fixed rules for every instrument in the asset class (overrides per-instrument selection)
    const plan = (cfg.classPlan || {})[asset];
    if (plan) for (const [id, vn] of plan) { const VF = { base: {}, trend200: { trend200: true }, calm: { skipHighVol: true }, trend200_calm: { trend200: true, skipHighVol: true } }[vn] || {};
      const run = G.backtest(bars, id, { asset, regimes: regs, bench, filters: VF }); const split = bars[Math.floor(bars.length * 0.7)].t; let row = rows.find(x => x.strat === id);
      if (!row) { row = { strat: id, name: G.STRATS[id].name, compat: "class plan", verdict: "CLASS", reasons: [], metrics: run.metrics, is: G.subMetrics(run.trades.filter(t => t.t0 < split)), oos: G.subMetrics(run.trades.filter(t => t.t0 >= split)), refinement: { chosen: vn, variants: [] }, sens: [], regimeStats: {} }; rows.push(row); }
      Object.assign(row, { classPlan: true, refinement: Object.assign({}, row.refinement, { chosen: vn }), chosenAll: G.subMetrics(run.trades), chosenOOS: G.subMetrics(run.trades.filter(t => t.t0 >= split)), trades: run.trades.map(trim),
        open: run.open ? { t0: run.open.t0, side: run.open.side, entry: run.open.entry, entry0: run.open.entry0, units: run.open.units, stop: run.open.stop, stop0: run.open.stop0, target: run.open.target, mark: run.open.mark, prevMark: run.open.prevMark, R: run.open.R } : null,
        pending: run.pending ? run.pending.map(o => ({ side: o.side, type: o.type, price: o.price != null ? o.price : null, offset: o.offset || null })) : null, curve: run.curve.filter((_, k) => k % 5 === 0).map(c => [c.t, Math.round(c.eq)]) }); }
    const picks = plan ? plan.map(x => x[0]) : G.selectForInstrument(rows.filter(r => r.metrics).map(r => ({ strat: r.strat, verdict: r.verdict, oos: r.chosenOOS, all: r.chosenAll }))).map(p => p.strat);
    const last = bars[bars.length - 1];
    results.push({ sym, asset, source: d.source, stale: !!d.stale, n: bars.length, from: bars[0].t, to: last.t, last: last.c, chg: last.c / bars[bars.length - 2].c - 1, regimeNow: regs[regs.length - 1], rows, picks,
      spark: bars.slice(-120).map(b => +b.c.toPrecision(6)), ohlc: bars.slice(-400).map(b => [Math.round(b.t / 1000), +b.o.toPrecision(6), +b.h.toPrecision(6), +b.l.toPrecision(6), +b.c.toPrecision(6), Math.round(b.v)]) });
    log("tested", sym, rows.map(r => r.strat + ":" + r.verdict[0]).join(" "), "picks:", picks.join(",") || "none");
  }
  // ---- accounts ----
  const costOf = a => G.ASSET[a].costBps; const asOf = Math.max(...Object.values(series).map(d => d.bars[d.bars.length - 1].t));
  const mkCands = (keys) => { const c = []; for (const r of results) for (const row of r.rows) if (row.trades && keys.has(r.sym + "|" + row.strat)) c.push({ symbol: r.sym, asset: r.asset, strat: row.strat, trades: row.trades, open: row.open, enabled: true, costBps: costOf(r.asset), lastT: r.to }); return c; };
  // ---- extra sleeves: index mean-reversion (RSI(2), original rules) and crypto funding carry ----
  const sleeveC = []; const SL = cfg.sleeves || {};
  for (const [sym, a] of SL.meanrev || []) { const d = series[sym]; if (!d) continue; const r = G.backtest(d.bars, "rsi2", { asset: a });
    sleeveC.push({ symbol: sym, asset: "meanrev", sleeve: "meanrev", strat: "rsi2", trades: r.trades.map(trim), open: r.open ? Object.assign({}, r.open) : null, enabled: true, costBps: costOf(a), lastT: d.bars[d.bars.length - 1].t }); }
  if (SL.carry && !DEMO) { const { funding } = require(path.join(ROOT, "src/data.js")); for (const coin of SL.carry) { try { const f = await funding(coin, path.join(ROOT, "data")); const x = G.carryTrades(f);
        sleeveC.push({ symbol: coin + "-CARRY", asset: "carry", sleeve: "carry", strat: "carry", trades: x.trades, open: x.open, enabled: true, costBps: 0, lastT: f[f.length - 1].t }); log("carry", coin, f.length, "funding prints"); }
      catch (e) { errors.push({ sym: coin + "-CARRY", asset: "carry", error: String(e.message || e) }); } } }
  const proposed = new Set(results.flatMap(r => r.picks.map(p => r.sym + "|" + p)));
  const approved = new Set(cfg.approved || []); for (const r of results) if ((cfg.classPlan || {})[r.asset]) r.picks.forEach(p => approved.add(r.sym + "|" + p));
  if (approved.size && !state.accountStart) { state.accountStart = asOf; log("account track record starts", new Date(asOf).toISOString()); }
  if (!approved.size) delete state.accountStart;
  // prices used to flatten at each kill-switch time: first daily close at/after the halt (or the latest close)
  const haltPx = {}; for (const h of cfg.halts || []) for (const [sym, d] of Object.entries(series)) { const b = d.bars.find(x => x.t >= h.from - 864e5 + 1) || d.bars[d.bars.length - 1]; (haltPx[sym] = haltPx[sym] || {})[h.from] = b.c; }
  const riskCfg = Object.assign({}, cfg.risk, { startEquity: cfg.account.startEquity, asOf, halts: cfg.halts || [], haltPx });
  const oosStart = Math.min(...results.map(r => r.from + (r.to - r.from) * 0.7));
  const EN = (cfg.sleeves && cfg.sleeves.enabled) || {}, onC = sleeveC.filter(x => EN[x.sleeve]);
  const live = G.accountSim(mkCands(approved).concat(onC), Object.assign({}, riskCfg, { start: state.accountStart || asOf }));
  const oosBook = G.accountSim(mkCands(proposed).concat(onC), Object.assign({}, riskCfg, { start: oosStart, halts: [] }));
  // ---- sleeve report: each optional sleeve alone, and the directional book with / without it (same window, same risk) ----
  const sleeveReport = {}; { const dirC = mkCands(proposed), base = G.accountSim(dirC, Object.assign({}, riskCfg, { start: oosStart, halts: [] })), yrs = (asOf - oosStart) / 365.25 / 864e5, cg = n => (n / riskCfg.startEquity) ** (1 / yrs) - 1;
    const sum = a => ({ cagr: cg(a.nav), dd: a.stats.maxDD, wr: a.stats.winRate, pf: a.stats.pf, trades: a.stats.trades, avgHold: a.closed.length ? a.closed.reduce((x, t) => x + t.hold, 0) / a.closed.length : 0 });
    sleeveReport.directional = sum(base);
    for (const name of ["meanrev", "carry"]) { const C = sleeveC.filter(x => x.sleeve === name); if (!C.length) continue;
      const alone = G.accountSim(C, Object.assign({}, riskCfg, { start: oosStart, halts: [] })), withIt = G.accountSim(dirC.concat(C), Object.assign({}, riskCfg, { start: oosStart, halts: [] }));
      const mo = (a) => { const m = {}; a.closed.forEach(t => { const k = new Date(t.t1).toISOString().slice(0, 7); m[k] = (m[k] || 0) + t.pnl; }); return m; }, A = mo(base), B = mo(alone), ks = [...new Set([...Object.keys(A), ...Object.keys(B)])];
      const x = ks.map(k => A[k] || 0), y = ks.map(k => B[k] || 0), mx = x.reduce((p, q) => p + q, 0) / (x.length || 1), my = y.reduce((p, q) => p + q, 0) / (y.length || 1);
      let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
      const yr = {}; let e0 = riskCfg.startEquity; for (const t of [...alone.closed].sort((p, q) => p.t1 - q.t1)) { const y = new Date(t.t1).getUTCFullYear(); yr[y] = yr[y] || { s: e0, p: 0, n: 0, w: 0 }; yr[y].p += t.pnl; yr[y].n++; if (t.pnl > 0) yr[y].w++; e0 += t.pnl; }
      sleeveReport[name] = { enabled: !!EN[name], instruments: C.map(c => c.symbol), alone: sum(alone), withIt: sum(withIt), corr: sxx && syy ? sxy / Math.sqrt(sxx * syy) : null,
        years: Object.fromEntries(Object.entries(yr).map(([y, v]) => [y, { ret: v.p / v.s, n: v.n, wr: v.w / v.n }])),
        book: { curve: alone.curve, closed: alone.closed.slice(0, 400), open: alone.open, nav: alone.nav, unrealized: alone.unrealized, realized: alone.realized } }; } }
  const readiness = G.liveReadiness(live, cfg.broker);
  const strip = a => Object.assign({}, a, { fills: a.fills.slice(0, 1500), log: a.log.slice(0, 600), closed: a.closed.slice(0, 1500) });
  const out = { meta: { built: Date.now(), asOf, demo: DEMO, account: cfg.account, risk: cfg.risk, errors, sleeves: cfg.sleeves || null, sleeveReport, classPlan: cfg.classPlan || null, halts: cfg.halts || [], repo: process.env.GITHUB_REPOSITORY || "Abhinavsatyapu/gti-trader-intel", approved: [...approved], proposed: [...proposed], liveRules: G.LIVE_RULES, refinements: G.REFINEMENTS.map(r => ({ id: r.id, label: r.label })) },
    research: R, results, account: strip(live), oosBook: strip(oosBook), readiness };
  fs.mkdirSync(path.join(ROOT, "docs"), { recursive: true });
  const json = JSON.stringify(out); const enc = await seal(json);
  fs.writeFileSync(path.join(ROOT, "docs/data.enc.json"), enc);
  for (const f of ["docs/data.json"]) { try { fs.unlinkSync(path.join(ROOT, f)); } catch (e) {} }
  if (process.argv.includes("--plain")) fs.writeFileSync(path.join(ROOT, "docs/data.json"), json); // local debugging only
  const tpl = fs.readFileSync(path.join(ROOT, "src/dashboard.html"), "utf8");
  fs.writeFileSync(path.join(ROOT, "docs/index.html"), tpl.replace("/*__DATA__*/null", enc));
  log("built docs/index.html (encrypted)", (enc.length / 1e6).toFixed(2) + " MB", "proposed", proposed.size, "approved", approved.size, "errors", errors.length);
  fs.writeFileSync(stateF, JSON.stringify(state, null, 2));
})().catch(e => { console.error(e); process.exit(1); });
