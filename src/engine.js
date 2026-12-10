// GTI engine — indicators, strategies, backtester, validation, regimes, paper portfolio, live gate.
// Runs unchanged in the browser and in Node. No look-ahead: signals use bars <= i, fills happen on i (close) or i+1.
(function (root) {
  "use strict";
  // ---------------- indicators ----------------
  const nanArr = n => new Array(n).fill(NaN);
  function sma(x, n) { const o = nanArr(x.length); let s = 0; for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
  function ema(x, n) { const o = nanArr(x.length), k = 2 / (n + 1); let e = NaN; for (let i = 0; i < x.length; i++) { if (i === n - 1) { let s = 0; for (let j = 0; j < n; j++) s += x[j]; e = s / n; } else if (i >= n) e = x[i] * k + e * (1 - k); o[i] = e; } return o; }
  function wilder(x, n) { const o = nanArr(x.length); let s = 0, v = NaN; for (let i = 0; i < x.length; i++) { if (i < n) { s += x[i]; if (i === n - 1) v = s / n; } else v = (v * (n - 1) + x[i]) / n; o[i] = v; } return o; }
  function trueRange(b) { return b.map((k, i) => i === 0 ? k.h - k.l : Math.max(k.h - k.l, Math.abs(k.h - b[i - 1].c), Math.abs(k.l - b[i - 1].c))); }
  const atr = (b, n) => wilder(trueRange(b), n);
  function rsi(c, n) { const g = [0], l = [0]; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g.push(Math.max(d, 0)); l.push(Math.max(-d, 0)); }
    const ag = wilder(g.slice(1), n), al = wilder(l.slice(1), n); const o = nanArr(c.length);
    for (let i = 0; i < ag.length; i++) { const a = ag[i], b = al[i]; o[i + 1] = isNaN(a) ? NaN : b === 0 ? 100 : 100 - 100 / (1 + a / b); } return o; }
  function adx(b, n) { const len = b.length, pdm = [0], mdm = [0];
    for (let i = 1; i < len; i++) { const up = b[i].h - b[i - 1].h, dn = b[i - 1].l - b[i].l; pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0); }
    const tr = trueRange(b), str = wilder(tr.slice(1), n), sp = wilder(pdm.slice(1), n), sm = wilder(mdm.slice(1), n);
    const dx = str.map((t, i) => { const p = 100 * sp[i] / t, m = 100 * sm[i] / t; return p + m === 0 ? 0 : 100 * Math.abs(p - m) / (p + m); });
    const firstValid = dx.findIndex(v => !isNaN(v)); const o = nanArr(len);
    if (firstValid < 0) return o; const ad = wilder(dx.slice(firstValid), n);
    for (let i = 0; i < ad.length; i++) o[i + firstValid + 1] = ad[i]; return o; }
  // highest high / lowest low of the n bars ENDING at i (inclusive)
  function rollMax(x, n) { const o = nanArr(x.length); for (let i = n - 1; i < x.length; i++) { let m = -Infinity; for (let j = i - n + 1; j <= i; j++) if (x[j] > m) m = x[j]; o[i] = m; } return o; }
  function rollMin(x, n) { const o = nanArr(x.length); for (let i = n - 1; i < x.length; i++) { let m = Infinity; for (let j = i - n + 1; j <= i; j++) if (x[j] < m) m = x[j]; o[i] = m; } return o; }
  const IND = { sma, ema, wilder, atr, rsi, adx, rollMax, rollMin, trueRange };

  // ---------------- asset classes ----------------
  const ASSET = {
    us_equity:    { label: "US equities",    costBps: 3,  shorts: false, maxLev: 1,  barsPerYear: 252 },
    india_equity: { label: "Indian equities", costBps: 12, shorts: false, maxLev: 1,  barsPerYear: 248 },
    crypto:       { label: "Crypto",          costBps: 12, shorts: true,  maxLev: 1,  barsPerYear: 365 },
    fx:           { label: "Forex",           costBps: 1.5,shorts: true,  maxLev: 5,  barsPerYear: 260 },
    futures:      { label: "Futures (ETF proxies)", costBps: 4, shorts: true, maxLev: 3, barsPerYear: 252 },
    carry:        { label: "Crypto carry", costBps: 0, shorts: false, maxLev: 1, barsPerYear: 365 },
    options:      { label: "Options",         costBps: 0,  shorts: true,  maxLev: 1,  barsPerYear: 252 }
  };

  // ---------------- strategies ----------------
  // entry(i) returns an order evaluated at the CLOSE of bar i:
  //   {side, type:'close'}                      fill at c[i]
  //   {side, type:'open'}                       fill at o[i+1]
  //   {side, type:'stop', price}                fill on bar i+1 if touched (gap -> open)
  //   {side, type:'stopFromOpen', offset}       stop at o[i+1] ± offset (offset known at i)
  // plus stop (abs) or stopDist, target (abs) or targetDist, maxBars, sizeMode
  const S = {};
  S.turtle1 = { id: "turtle1", name: "Turtle System 1 (20/10)", params: { entryN: 20, exitN: 10, atrN: 20, stopN: 2 }, warmup: 60,
    prepare(b, p) { const h = b.map(x => x.h), l = b.map(x => x.l); return { hh: rollMax(h, p.entryN), ll: rollMin(l, p.entryN), xh: rollMax(h, p.exitN), xl: rollMin(l, p.exitN), N: atr(b, p.atrN) }; },
    entry(i, b, d, p, ctx) { const N = d.N[i]; if (!(N > 0)) return null;
      if (ctx.lastTradeWinner) { // System-1 skip rule: after a winner, skip the next breakout (approximated with the last taken trade)
        if (b[i].h > d.hh[i - 1] || b[i].l < d.ll[i - 1]) ctx.lastTradeWinner = false; return null; }
      const L = { side: 1, type: "stop", price: d.hh[i] + 1e-9, stopDist: p.stopN * N, sizeMode: "N", N };
      const Sh = { side: -1, type: "stop", price: d.ll[i] - 1e-9, stopDist: p.stopN * N, sizeMode: "N", N };
      return [L, Sh]; },
    manage(i, b, d, p, pos) { if (pos.side > 0) pos.stop = Math.max(pos.stop, d.xl[i]); else pos.stop = Math.min(pos.stop, d.xh[i]); } };
  S.turtle2 = Object.assign({}, S.turtle1, { id: "turtle2", name: "Turtle System 2 (55/20)", params: { entryN: 55, exitN: 20, atrN: 20, stopN: 2 }, warmup: 80,
    entry(i, b, d, p) { const N = d.N[i]; if (!(N > 0)) return null;
      return [{ side: 1, type: "stop", price: d.hh[i] + 1e-9, stopDist: p.stopN * N, sizeMode: "N", N }, { side: -1, type: "stop", price: d.ll[i] - 1e-9, stopDist: p.stopN * N, sizeMode: "N", N }]; } });
  S.holygrail = { id: "holygrail", name: "Holy Grail (ADX>30 + 20EMA pullback)", params: { adxN: 14, adxMin: 30, emaN: 20, swingN: 20, maxBars: 10 }, warmup: 60,
    prepare(b, p) { const c = b.map(x => x.c); return { adx: adx(b, p.adxN), e: ema(c, p.emaN), hh: rollMax(b.map(x => x.h), p.swingN), ll: rollMin(b.map(x => x.l), p.swingN) }; },
    entry(i, b, d, p) { const k = b[i], a = d.adx[i], e = d.e[i]; if (!(a > p.adxMin) || isNaN(e)) return null;
      const up = d.e[i] > d.e[i - 5], dn = d.e[i] < d.e[i - 5];
      if (up && k.l <= e && k.c >= e * 0.995 && d.hh[i] > k.h) return { side: 1, type: "stop", price: k.h + 1e-9, stop: k.l, target: d.hh[i], maxBars: p.maxBars };
      if (dn && k.h >= e && k.c <= e * 1.005 && d.ll[i] < k.l) return { side: -1, type: "stop", price: k.l - 1e-9, stop: k.h, target: d.ll[i], maxBars: p.maxBars };
      return null; } };
  S.rsi2 = { id: "rsi2", name: "Connors RSI(2)", params: { rsiN: 2, entry: 5, trendN: 200, exitN: 5, catAtr: 3, noStop: 0 }, warmup: 210,
    prepare(b, p) { const c = b.map(x => x.c); return { r: rsi(c, p.rsiN), t: sma(c, p.trendN), x: sma(c, p.exitN), a: atr(b, 14) }; },
    entry(i, b, d, p) { const c = b[i].c; if (isNaN(d.t[i]) || isNaN(d.r[i])) return null;
      const dist = p.noStop ? null : p.catAtr * d.a[i];
      if (c > d.t[i] && d.r[i] < p.entry) return { side: 1, type: "close", stopDist: dist, riskRef: p.catAtr * d.a[i] };
      if (c < d.t[i] && d.r[i] > 100 - p.entry) return { side: -1, type: "close", stopDist: dist, riskRef: p.catAtr * d.a[i] };
      return null; },
    exit(i, b, d, p, pos) { const c = b[i].c; return (pos.side > 0 && c > d.x[i]) || (pos.side < 0 && c < d.x[i]) ? "close" : null; } };
  S.williams_vb = { id: "williams_vb", name: "Williams volatility breakout", intradayOnly: true, params: { k: 0.6, stopK: 0.5 }, warmup: 5,
    prepare() { return {}; },
    entry(i, b, d, p) { const r = b[i].h - b[i].l; if (!(r > 0)) return null;
      return [{ side: 1, type: "stopFromOpen", offset: p.k * r, stopDist: p.stopK * r, maxBars: 0 }, { side: -1, type: "stopFromOpen", offset: p.k * r, stopDist: p.stopK * r, maxBars: 0 }]; } };
  S.minervini_tt = { id: "minervini_tt", name: "Minervini Trend Template + pivot", params: { pivotN: 20, maxStopPct: 0.08, beR: 2 }, warmup: 260,
    prepare(b, p, ctx) { const c = b.map(x => x.c); return { s50: sma(c, 50), s150: sma(c, 150), s200: sma(c, 200), hi52: rollMax(b.map(x => x.h), 252), lo52: rollMin(b.map(x => x.l), 252), piv: rollMax(b.map(x => x.h), p.pivotN), a10: atr(b, 10), a50: atr(b, 50) }; },
    template(i, b, d, ctx) { const c = b[i].c; if (isNaN(d.s200[i - 22]) || isNaN(d.hi52[i])) return false;
      let ok = c > d.s150[i] && c > d.s200[i] && d.s150[i] > d.s200[i] && d.s200[i] > d.s200[i - 22] && d.s50[i] > d.s150[i] && d.s50[i] > d.s200[i] && c > d.s50[i] && c >= 1.3 * d.lo52[i] && c >= 0.75 * d.hi52[i];
      if (ok && ctx.bench) { const bi = ctx.benchIdx(b[i].t), bj = ctx.benchIdx(b[i - 126] && b[i - 126].t); if (bi != null && bj != null) ok = c / b[i - 126].c > ctx.bench[bi].c / ctx.bench[bj].c; }
      return ok; },
    entry(i, b, d, p, ctx) { if (i < 130 || !this.template(i, b, d, ctx)) return null;
      const contraction = d.a10[i] < d.a50[i]; if (!contraction) return null;
      const lvl = d.piv[i]; return { side: 1, type: "stop", price: lvl + 1e-9, stopPct: p.maxStopPct }; },
    manage(i, b, d, p, pos) { if (pos.side > 0 && b[i].c >= pos.entry + p.beR * pos.risk) pos.stop = Math.max(pos.stop, pos.entry); },
    exit(i, b, d, p, pos) { return b[i].c < d.s50[i] ? "open" : null; } };
  S.momburst = { id: "momburst", name: "Stockbee Momentum Burst", params: { pct: 0.04, closeTop: 0.3, hold: 4 }, warmup: 25,
    prepare() { return {}; },
    entry(i, b, d, p) { const k = b[i], y = b[i - 1], z = b[i - 2]; if (!y || !z) return null;
      const chg = k.c / y.c - 1; const rng = k.h - k.l; if (!(rng > 0)) return null;
      const closeNearHigh = (k.h - k.c) / rng <= p.closeTop, volUp = k.v > y.v;
      const nrOrDown = (y.h - y.l) < (z.h - z.l) || y.c < z.c;
      let recentBurst = false; for (let j = i - 3; j < i; j++) if (b[j] && b[j - 1] && b[j].c / b[j - 1].c - 1 >= p.pct) recentBurst = true;
      if (chg >= p.pct && closeNearHigh && volUp && nrOrDown && !recentBurst) return { side: 1, type: "open", stop: k.l, maxBars: p.hold };
      return null; } };
  const STRATS = S;

  // ---------------- regimes ----------------
  function regimes(b) {
    const c = b.map(x => x.c), a = adx(b, 14), s50 = sma(c, 50), s200 = sma(c, 200), at = atr(b, 14);
    const atrPct = at.map((v, i) => v / c[i]); const out = new Array(b.length).fill(null);
    for (let i = 0; i < b.length; i++) {
      if (isNaN(a[i]) || isNaN(s200[i]) || i < 60) continue;
      const lo = Math.max(0, i - 252); const win = atrPct.slice(lo, i + 1).filter(v => !isNaN(v)).sort((x, y) => x - y);
      const pct = win.length ? win.findIndex(v => v >= atrPct[i]) / win.length : 0.5;
      const slope = (s50[i] - s50[i - 10]) / s50[i - 10];
      let trend = "mixed"; if (a[i] > 25 && slope > 0 && c[i] > s200[i]) trend = "trend_up"; else if (a[i] > 25 && slope < 0 && c[i] < s200[i]) trend = "trend_down"; else if (a[i] < 20) trend = "range";
      const vol = pct > 0.8 ? "high_vol" : pct < 0.2 ? "low_vol" : "normal_vol";
      out[i] = { trend, vol, adx: a[i], atrPct: atrPct[i], volPct: pct, tags: [trend, vol] };
    }
    return out;
  }

  // ---------------- backtester ----------------
  function backtest(bars, stratId, opts = {}) {
    const st = STRATS[stratId]; const p = Object.assign({}, st.params, opts.params || {});
    const ac = ASSET[opts.asset || "us_equity"]; const cost = (opts.costBps != null ? opts.costBps : ac.costBps) / 1e4;
    const allowShort = opts.allowShort != null ? opts.allowShort : ac.shorts;
    const riskPct = opts.riskPct || 0.01, eq0 = opts.equity || 100000;
    const ctx = { bench: opts.bench || null, benchIdx: makeIdx(opts.bench), lastTradeWinner: false };
    const d = st.prepare(bars, p, ctx); const reg = opts.regimeGate ? (opts.regimes || regimes(bars)) : null;
    const atrP = (() => { const a = atr(bars, 20); return a.map((v, i) => v / bars[i].c); })();
    const volMultAt = i => { const lo = Math.max(0, i - 252), w = atrP.slice(lo, i + 1).filter(v => v > 0).sort((x, y) => x - y); if (w.length < 60 || !(atrP[i] > 0)) return 1;
      return Math.max(0.5, Math.min(1.5, w[Math.floor(w.length / 2)] / atrP[i])); };
    const F = opts.filters || {}; const s200 = F.trend200 ? sma(bars.map(x => x.c), 200) : null;
    const regF = (F.skipHighVol || F.skipRange) ? (opts.regimes || regimes(bars)) : null;
    let cash = eq0, pos = null, pending = null, pendingExit = false; const trades = [], curve = [];
    const fillPrice = (px, side) => px * (1 + side * cost);
    const open = (i, side, px, o) => {
      const entry = fillPrice(px, side);
      let stop = o.stop != null ? o.stop : o.stopDist != null ? entry - side * o.stopDist : o.stopPct != null ? entry * (1 - side * o.stopPct) : null;
      if (stop != null && (stop - entry) * side >= 0) return; // invalid stop
      const riskPer = stop != null ? Math.abs(entry - stop) : (o.riskRef || entry * 0.05);
      const eq = cash; let qty = o.sizeMode === "N" ? (eq * riskPct) / o.N : (eq * riskPct) / riskPer;
      qty = Math.min(qty, (eq * ac.maxLev) / entry); if (!(qty > 0)) return;
      pos = { side, entry, entry0: entry, qty, qty0: qty, units: 1, lastAdd: entry, N: o.N, stop, stop0: stop, risk: riskPer, volMult: volMultAt(i), target: o.target != null ? o.target : (o.targetDist != null ? entry + side * o.targetDist : null), maxBars: o.maxBars, i0: i, t0: bars[i].t, regime: reg ? reg[i] : null };
    };
    const close = (i, px, why) => { if (why === "stop" && pos.stop !== pos.stop0) why = (pos.side > 0 ? pos.stop >= pos.entry : pos.stop <= pos.entry) ? "trailing stop" : "channel exit"; const exit = fillPrice(px, -pos.side); const pnl = (exit - pos.entry) * pos.side * pos.qty; cash += pnl;
      const R = ((exit - pos.entry) * pos.side * pos.qty) / (pos.risk * pos.qty0);
      trades.push({ side: pos.side, t0: pos.t0, t1: bars[i].t, entry: pos.entry, entry0: pos.entry0, units: pos.units, volMult: pos.volMult, exit, stop0: pos.stop0, pnl, ret: pnl / (cash - pnl), R, bars: i - pos.i0, why, regime: pos.regime ? pos.regime.trend : null });
      ctx.lastTradeWinner = pnl > 0; pos = null; };
    for (let i = st.warmup; i < bars.length; i++) {
      const k = bars[i];
      if (pendingExit && pos) { close(i, k.o, "rule"); pendingExit = false; }
      if (pending && !pos) {
        for (const o of pending) { if (o.side < 0 && !allowShort) continue;
          let px = null;
          if (o.type === "open") px = k.o;
          else if (o.type === "stop") { if (o.side > 0 && k.h >= o.price) px = Math.max(o.price, k.o); if (o.side < 0 && k.l <= o.price) px = Math.min(o.price, k.o); }
          else if (o.type === "stopFromOpen") { const lv = k.o + o.side * o.offset; if (o.side > 0 && k.h >= lv) px = lv; if (o.side < 0 && k.l <= lv) px = lv; }
          if (px != null) { open(i, o.side, px, o); if (pos) { pos.fillBar = true; pos.fillType = o.type; break; } } }
        pending = null;
      }
      if (pos) { // intrabar exits along an OHLC path model: up-close bars go O→L→H→C, down-close bars go O→H→L→C
        let done = false; const upBar = k.c >= k.o;
        let pts = upBar ? [k.o, k.l, k.h] : [k.o, k.h, k.l];
        if (pos.fillBar && pos.fillType !== "open") { // filled intrabar by a stop order: daily bars can't tell whether the adverse
          // extreme came before or after the fill, so assume the worst (adverse extreme after the fill, before any target)
          pts = pos.side > 0 ? [k.l, k.h] : [k.h, k.l]; }
        for (let q = 0; q < pts.length && !done; q++) { const x = pts[q], first = q === 0 && !pos.fillBar;
          if (pos.stop != null && (pos.side > 0 ? x <= pos.stop : x >= pos.stop)) { close(i, first ? x : pos.stop, "stop"); done = true; break; }
          if (pos.target != null && (pos.side > 0 ? x >= pos.target : x <= pos.target)) { close(i, first ? x : pos.target, "target"); done = true; break; } }
        if (!done && pos.stop != null && (pos.side > 0 ? k.c <= pos.stop : k.c >= pos.stop)) { close(i, k.c, "stop"); done = true; }
        if (!done && pos.maxBars != null && i - pos.i0 >= pos.maxBars) { close(i, k.c, "time"); done = true; }
        if (!done && st.exit) { const e = st.exit(i, bars, d, p, pos); if (e === "close") { close(i, k.c, "rule"); done = true; } else if (e === "open") pendingExit = true; }
        if (!done && pos) { pos.fillBar = false; if (st.manage) st.manage(i, bars, d, p, pos);
          // Turtle pyramiding (Faith, Original Turtle Rules): add 1 unit every ½N in favour, max 4 units; all stops move to 2N from the last add
          if (opts.pyramid && pos.N > 0 && pos.units < (opts.pyramid.max || 4)) { const step = 0.5 * pos.N, lvl = pos.lastAdd + pos.side * step;
            const hit = pos.side > 0 ? k.h >= lvl : k.l <= lvl; if (hit) { const fpx = fillPrice(pos.side > 0 ? Math.max(lvl, k.o) : Math.min(lvl, k.o), pos.side);
              const add = Math.min(pos.qty0, Math.max(0, (cash * ac.maxLev) / fpx - pos.qty)); if (add > 0) { pos.entry = (pos.entry * pos.qty + fpx * add) / (pos.qty + add); pos.qty += add; pos.units++; pos.lastAdd = fpx;
                const ns = fpx - pos.side * 2 * pos.N; pos.stop = pos.side > 0 ? Math.max(pos.stop, ns) : Math.min(pos.stop, ns); } } } }
      }
      if (!pos && !pending && !pendingExit && i < bars.length) {
        if (!reg || (reg[i] && reg[i].tags.some(t => (st.regimes || opts.regimeTags || []).includes(t)))) {
          let o = st.entry(i, bars, d, p, ctx); if (o) { o = Array.isArray(o) ? o : [o];
            if (F.trend200) o = o.filter(x => !isNaN(s200[i]) && (x.side > 0 ? k.c > s200[i] : k.c < s200[i]));
            if (F.skipHighVol && regF[i] && regF[i].vol === "high_vol") o = [];
            if (F.skipRange && regF[i] && regF[i].trend === "range") o = [];
            if (!o.length) o = null; }
          if (o) {
            const imm = o.find(x => x.type === "close" && (x.side > 0 || allowShort));
            if (imm) open(i, imm.side, k.c, imm); else if (i < bars.length - 1) pending = o; else pending = o; }
        }
      }
      const unreal = pos ? (k.c - pos.entry) * pos.side * pos.qty : 0; curve.push({ t: k.t, eq: cash + unreal });
    }
    const openPos = pos ? Object.assign({}, pos, { R: ((bars[bars.length - 1].c - pos.entry) * pos.side * pos.qty) / (pos.risk * pos.qty0), prevMark: bars.length > 1 ? bars[bars.length - 2].c : null, mark: bars[bars.length - 1].c }) : null;
    const pendingOrders = pending ? pending.filter(o => o.side > 0 || allowShort) : null;
    return { strat: stratId, params: p, trades, curve, open: openPos, pending: pendingOrders, metrics: metrics(trades, curve, eq0, ac.barsPerYear) };
  }
  function makeIdx(series) { if (!series) return () => null; const m = new Map(); series.forEach((x, i) => m.set(dayKey(x.t), i)); return t => t == null ? null : (m.has(dayKey(t)) ? m.get(dayKey(t)) : null); }
  const dayKey = t => Math.floor(t / 864e5);

  // Crypto funding carry (market-neutral): long spot + short perpetual. Enter when the trailing 7-day average
  // funding rate is above `enter` (per 8h); exit when it drops below `exit`. P&L = funding collected − round-trip costs.
  // Returned as trades on a notional of 100 with a reference 'stop' 5% away, so the book sizes it by notional.
  function carryTrades(fund, p = {}) { const enter = p.enter != null ? p.enter : 0.0001, exit = p.exit != null ? p.exit : 0, cost = p.cost != null ? p.cost : 0.0025, win = p.win || 21;
    const f = [...fund].sort((a, b) => a.t - b.t), out = []; let pos = null, acc = 0;
    for (let i = win; i < f.length; i++) { let m = 0; for (let j = i - win; j < i; j++) m += f[j].r; m /= win;
      if (pos) { acc += f[i].r; if (m < exit || i === f.length - 1 && false) { const ret = acc - cost; out.push({ side: 1, t0: pos, t1: f[i].t, entry: 100, exit: 100 * (1 + ret), entry0: 100, stop0: 95, R: ret * 100 / 5, why: "funding turned", units: 1, volMult: 1 }); pos = null; acc = 0; } }
      else if (m > enter) { pos = f[i].t; acc = 0; } }
    const open = pos ? { t0: pos, side: 1, entry: 100, entry0: 100, stop0: 95, stop: 95, mark: 100 * (1 + acc - cost / 2), prevMark: 100 * (1 + acc - cost / 2), R: (acc - cost / 2) * 20, units: 1, volMult: 1 } : null;
    return { trades: out, open }; }
  // ---------------- metrics & validation ----------------
  function maxDD(eqs) { let pk = -Infinity, dd = 0; for (const e of eqs) { pk = Math.max(pk, e); dd = Math.max(dd, (pk - e) / pk); } return dd; }
  function metrics(trades, curve, eq0, bpy) {
    const n = trades.length, w = trades.filter(t => t.pnl > 0), l = trades.filter(t => t.pnl <= 0);
    const gw = w.reduce((s, t) => s + t.pnl, 0), gl = -l.reduce((s, t) => s + t.pnl, 0);
    const eqs = curve.map(c => c.eq); const end = eqs.length ? eqs[eqs.length - 1] : eq0;
    const rets = []; for (let i = 1; i < eqs.length; i++) rets.push(eqs[i] / eqs[i - 1] - 1);
    const mu = rets.reduce((s, r) => s + r, 0) / (rets.length || 1); const sd = Math.sqrt(rets.reduce((s, r) => s + (r - mu) ** 2, 0) / (rets.length || 1));
    const dn = Math.sqrt(rets.reduce((s, r) => s + Math.min(r, 0) ** 2, 0) / (rets.length || 1));
    const years = eqs.length / bpy; const mdd = maxDD(eqs);
    const avgR = n ? trades.reduce((s, t) => s + t.R, 0) / n : 0; const wr = n ? w.length / n : 0;
    const avgW = w.length ? w.reduce((s, t) => s + t.R, 0) / w.length : 0, avgL = l.length ? l.reduce((s, t) => s + t.R, 0) / l.length : 0;
    // risk of ruin (Balsara-style approximation, 1% risk, ruin = -50%)
    const edge = wr * avgW + (1 - wr) * avgL; const ror = n < 10 ? null : edge <= 0 ? 1 : Math.min(1, Math.pow((1 - edge / Math.max(1e-9, (avgW - avgL) / 2)) / (1 + edge / Math.max(1e-9, (avgW - avgL) / 2)), 50));
    return { trades: n, winRate: wr, profitFactor: gl > 0 ? gw / gl : (gw > 0 ? Infinity : 0), expectancyR: avgR, avgWinR: avgW, avgLossR: avgL,
      totalReturn: end / eq0 - 1, cagr: years > 0 ? Math.pow(Math.max(end, 1) / eq0, 1 / years) - 1 : 0, maxDD: mdd,
      sharpe: sd > 0 ? (mu / sd) * Math.sqrt(bpy) : 0, sortino: dn > 0 ? (mu / dn) * Math.sqrt(bpy) : 0,
      recovery: mdd > 0 ? (end / eq0 - 1) / mdd : 0, riskOfRuin: ror, exposureBars: trades.reduce((s, t) => s + t.bars, 0) / (eqs.length || 1), years };
  }
  function subMetrics(trades, riskPct = 0.01) { const n = trades.length; let e = 1, pk = 1, dd = 0; for (const t of trades) { e *= 1 + riskPct * t.R; pk = Math.max(pk, e); dd = Math.max(dd, 1 - e / pk); } const gw = trades.filter(t => t.R > 0).reduce((s, t) => s + t.R, 0), gl = -trades.filter(t => t.R <= 0).reduce((s, t) => s + t.R, 0);
    return { trades: n, profitFactor: gl > 0 ? gw / gl : (gw > 0 ? Infinity : 0), expectancyR: n ? trades.reduce((s, t) => s + t.R, 0) / n : 0, winRate: n ? trades.filter(t => t.R > 0).length / n : 0, maxDD: dd }; }
  function monteCarlo(trades, runs = 1000, riskPct = 0.01, seed = 7) {
    if (trades.length < 10) return null; let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const dds = [], fins = [];
    for (let r = 0; r < runs; r++) { let eq = 1, pk = 1, dd = 0; for (let k = 0; k < trades.length; k++) { const t = trades[Math.floor(rnd() * trades.length)]; eq *= 1 + riskPct * t.R; pk = Math.max(pk, eq); dd = Math.max(dd, 1 - eq / pk); } dds.push(dd); fins.push(eq - 1); }
    dds.sort((a, b) => a - b); fins.sort((a, b) => a - b);
    return { dd50: dds[Math.floor(runs * 0.5)], dd95: dds[Math.floor(runs * 0.95)], ret5: fins[Math.floor(runs * 0.05)], ret50: fins[Math.floor(runs * 0.5)], pLoss: fins.filter(f => f < 0).length / runs };
  }
  const SENS = { turtle1: ["entryN", "exitN"], turtle2: ["entryN", "exitN"], holygrail: ["adxMin", "emaN"], rsi2: ["entry", "exitN"], williams_vb: ["k", "stopK"], minervini_tt: ["pivotN", "maxStopPct"], momburst: ["pct", "hold"] };
  // Pre-declared refinements (small fixed set — no parameter mining). Adopted only if they help on OUT-OF-SAMPLE data.
  const REFINEMENTS = [
    { id: "base", label: "Original rules", filters: {} },
    { id: "regime", label: "Only in the strategy's documented regimes", gate: true },
    { id: "trend200", label: "Only trade in the 200-day trend direction", filters: { trend200: true } },
    { id: "calm", label: "Skip high-volatility regimes", filters: { skipHighVol: true } },
    { id: "trend200_calm", label: "200-day trend direction + skip high volatility", filters: { trend200: true, skipHighVol: true } } ];
  function refine(bars, stratId, opts = {}) {
    const regs = opts.regimes || regimes(bars); const split = bars[Math.floor(bars.length * 0.7)].t; const out = [];
    for (const rf of REFINEMENTS) { if (rf.gate && !(opts.regimeTags && opts.regimeTags.length)) continue; const r = backtest(bars, stratId, Object.assign({}, opts, { regimes: regs, regimeGate: !!rf.gate, filters: rf.filters || {} }));
      out.push({ id: rf.id, label: rf.label, all: subMetrics(r.trades), is: subMetrics(r.trades.filter(t => t.t0 < split)), oos: subMetrics(r.trades.filter(t => t.t0 >= split)), run: r }); }
    const base = out[0]; let best = base;
    for (const v of out.slice(1)) { // must hold up out-of-sample: better OOS win rate or drawdown, without giving up expectancy
      const better = v.oos.trades >= 10 && v.oos.expectancyR >= base.oos.expectancyR * 0.95 && v.oos.profitFactor >= base.oos.profitFactor * 0.95 &&
        (v.oos.winRate > base.oos.winRate + 0.02 || v.oos.maxDD < base.oos.maxDD * 0.85) && v.is.profitFactor > 1.0;
      const score = x => x.oos.expectancyR * Math.sqrt(Math.max(1, x.oos.trades)) * (1 - x.oos.maxDD);
      if (better && score(v) >= score(best)) best = v; }
    return { variants: out.map(v => ({ id: v.id, label: v.label, all: v.all, is: v.is, oos: v.oos })), chosen: best.id, chosenRun: best.run };
  }
  function selectForInstrument(rows, maxPicks = 2) { // rows: [{strat, verdict, oos, all, chosen}]
    const ok = rows.filter(r => r.verdict === "VALIDATED").map(r => Object.assign({ score: r.oos.expectancyR * Math.sqrt(Math.max(1, r.oos.trades)) * (1 - r.all.maxDD) }, r));
    ok.sort((a, b) => b.score - a.score); return ok.slice(0, maxPicks); }
  function validate(bars, stratId, opts = {}) {
    if (STRATS[stratId].intradayOnly && !opts.intraday) return { verdict: "NEEDS_INTRADAY", reasons: ["enters and exits inside the same day — daily bars cannot resolve the order of high/low; needs intraday history"], base: null };
    const base = backtest(bars, stratId, opts); const split = bars[Math.floor(bars.length * 0.7)].t;
    const is = subMetrics(base.trades.filter(t => t.t0 < split)), oos = subMetrics(base.trades.filter(t => t.t0 >= split));
    const sens = []; for (const key of SENS[stratId] || []) for (const f of [0.8, 1.2]) { const v = STRATS[stratId].params[key] * f; const pp = {}; pp[key] = Number.isInteger(STRATS[stratId].params[key]) ? Math.max(1, Math.round(v)) : v;
      const r = backtest(bars, stratId, Object.assign({}, opts, { params: Object.assign({}, opts.params || {}, pp) })); sens.push({ key, factor: f, value: pp[key], pf: r.metrics.profitFactor, trades: r.metrics.trades }); }
    const regs = opts.regimes || regimes(bars); const gated = backtest(bars, stratId, Object.assign({}, opts, { regimeGate: true, regimes: regs }));
    const byRegime = {}; for (const t of base.trades) { const idx = bars.findIndex(b => b.t === t.t0); const rg = regs[idx] ? regs[idx].trend : "n/a"; (byRegime[rg] = byRegime[rg] || []).push(t); }
    const regimeStats = Object.fromEntries(Object.entries(byRegime).map(([k, v]) => [k, subMetrics(v)]));
    const mc = monteCarlo(base.trades, 1000, opts.riskPct || 0.01);
    const m = base.metrics, minSensPF = sens.length ? Math.min(...sens.map(x => x.pf)) : m.profitFactor;
    let verdict = "FAILED", reasons = [];
    if (m.trades < 30) { verdict = "INSUFFICIENT"; reasons.push(`only ${m.trades} trades (<30)`); }
    else { const ok = [ [m.profitFactor > 1.2, `PF ${fmt(m.profitFactor)} ≤ 1.2`], [oos.trades >= 10, `OOS trades ${oos.trades} < 10`], [oos.profitFactor > 1.05, `OOS PF ${fmt(oos.profitFactor)} ≤ 1.05`], [m.maxDD < 0.35, `max DD ${(m.maxDD * 100).toFixed(0)}% ≥ 35%`], [minSensPF > 1.0, `fragile: PF ${fmt(minSensPF)} with ±20% params`] ];
      reasons = ok.filter(x => !x[0]).map(x => x[1]); verdict = reasons.length === 0 ? "VALIDATED" : (m.profitFactor > 1.0 ? "MARGINAL" : "FAILED"); }
    return { base, is, oos, split, sens, gated: { metrics: gated.metrics }, regimeStats, mc, verdict, reasons, regimeNow: regs[regs.length - 1] };
  }
  const fmt = x => x === Infinity ? "∞" : (x == null || isNaN(x)) ? "–" : x.toFixed(2);

  // ---------------- account simulation (forward run of the approved rules, portfolio risk limits applied) ----------------
  const DEFAULT_RISK = { riskPerTrade: 0.005, maxOpen: 8, maxPerClass: 3, dailyLossLimit: 0.02, killSwitchDD: 0.10, startEquity: 100000,
    notionalCap: { us_equity: 0.25, india_equity: 0.25, crypto: 0.20, fx: 1.0, futures: 0.5, options: 0.1 } };
  function accountSim(candidates, cfg = {}) {
    const c = Object.assign({}, DEFAULT_RISK, cfg); const start = c.start || Date.now(); const asOf = c.asOf || Date.now();
    const ev = []; for (const cd of candidates) { if (!cd.enabled) continue;
      for (const t of cd.trades) if (t.t0 >= start) ev.push({ cd, t, closed: true });
      if (cd.open && cd.open.t0 >= start) ev.push({ cd, t: cd.open, closed: false }); }
    // manual kill switch: block entries inside a halt window and flatten everything open at the window start
    const halts = (c.halts || []).map(h => ({ from: h.from, to: h.to || Infinity })).filter(h => h.from <= asOf);
    const inHalt = t => halts.some(h => t >= h.from && t < h.to);
    for (const e of ev) { const h = halts.find(h => e.t.t0 < h.from && (!e.closed || e.t.t1 > h.from)); if (!h) continue;
      const hp = c.haltPx && c.haltPx[e.cd.symbol] && c.haltPx[e.cd.symbol][h.from]; if (!(hp > 0)) continue;
      e.t = Object.assign({}, e.t, { t1: Math.max(h.from, e.t.t0), exit: hp, why: "kill switch", R: e.t.stop0 != null ? (hp - e.t.entry) * e.t.side / Math.abs(e.t.entry - e.t.stop0) : 0 }); e.closed = true; }
    // chronological event queue: entries at t0, exits at t1 (exits first on the same timestamp)
    const Q = []; ev.forEach((e, k) => { Q.push({ t: e.t.t0, kind: 1, e, k }); if (e.closed) Q.push({ t: e.t.t1, kind: 0, e, k }); });
    Q.sort((x, y) => x.t - y.t || x.kind - y.kind);
    let eq = c.startEquity, peak = eq, halted = false; const closed = [], fills = [], log = [], open = [], dayPnl = {}, active = new Map(); let seq = 0; const taken = {};
    const dKey = t => Math.floor(t / 864e5);
    for (const q of Q) { const e = q.e, cls = e.cd.asset, sym = e.cd.symbol;
      if (q.kind === 0) { const tk = taken[q.k]; if (!tk) continue; active.delete(q.k);
        const pnl = (e.t.exit - e.t.entry) * e.t.side * tk.qty; eq += pnl; dayPnl[dKey(q.t)] = (dayPnl[dKey(q.t)] || 0) + pnl; peak = Math.max(peak, eq);
        fills.push({ id: tk.id, t: q.t, sym, asset: cls, side: e.t.side > 0 ? "SELL" : "BUY TO COVER", qty: tk.qty, px: e.t.exit, notional: tk.qty * e.t.exit, fee: tk.qty * e.t.exit * tk.costR, realized: pnl, strat: e.cd.strat, tag: e.t.why || "exit" });
        closed.push({ id: tk.id, sym, asset: cls, strat: e.cd.strat, side: e.t.side, qty: tk.qty, t0: e.t.t0, t1: e.t.t1, entry: e.t.entry, exit: e.t.exit, stop: e.t.stop0, R: e.t.R, pnl, fees: tk.qty * (e.t.entry + e.t.exit) * tk.costR, why: e.t.why, hold: (e.t.t1 - e.t.t0) / 864e5 });
        log.push({ t: q.t, lvl: pnl >= 0 ? "good" : "bad", msg: `CLOSE ${sym} @ ${e.t.exit.toFixed(4)} · ${e.t.why || "exit"} · ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)} (${e.t.R >= 0 ? "+" : ""}${e.t.R.toFixed(2)}R)` });
        if (!halted && c.killSwitchDD && (peak - eq) / peak >= c.killSwitchDD) { halted = true; log.push({ t: q.t, lvl: "bad", msg: `KILL SWITCH — drawdown ≥ ${(c.killSwitchDD * 100).toFixed(0)}%, new entries halted` }); }
        continue; }
      const act = [...active.values()]; let reject = null;
      if (inHalt(q.t)) reject = "manual kill switch"; else if (halted) reject = "kill switch active"; else if (act.length >= c.maxOpen) reject = "max open positions";
      else if (act.filter(x => x.cls === cls).length >= c.maxPerClass) reject = "asset-class limit";
      else if (act.some(x => x.symbol === sym && (!c.stackStrategies || x.sleeve === (e.cd.sleeve || "trend")))) reject = "position already open";
      else if (c.dailyLossLimit && (dayPnl[dKey(q.t)] || 0) <= -c.dailyLossLimit * eq) reject = "daily loss limit";
      if (reject) { log.push({ t: q.t, lvl: "warn", msg: `REJECT ${e.t.side > 0 ? "BUY" : "SELL"} ${sym} · ${e.cd.strat} · ${reject}` }); continue; }
      let rp = (c.riskByClass && c.riskByClass[cls] != null) ? c.riskByClass[cls] : c.riskPerTrade;
      if (c.volTarget) rp *= (e.t.volMult || 1);
      if (c.ddThrottle) { const dd = (peak - eq) / peak; for (const th of c.ddThrottle) if (dd >= th.dd) rp = Math.min(rp, (c.riskByClass && c.riskByClass[cls] != null ? c.riskByClass[cls] : c.riskPerTrade) * th.mult); }
      if (c.maxHeat) { const heat = [...active.keys()].reduce((x, k) => x + (taken[k] ? taken[k].risk$ : 0), 0); if (heat + eq * rp > c.maxHeat * eq) { log.push({ t: q.t, lvl: "warn", msg: `REJECT ${sym} · portfolio heat limit` }); continue; } }
      const risk$ = eq * rp, perUnit = Math.abs((e.t.entry0 || e.t.entry) - e.t.stop0) || e.t.entry * 0.05;
      let qty = (risk$ / perUnit) * (e.t.units || 1); const cap = (c.notionalCap[cls] || 0.25) * eq / e.t.entry; if (qty > cap) qty = cap;
      const dec = e.t.entry > 1000 ? 4 : e.t.entry > 10 ? 2 : 0; qty = cls === "crypto" || cls === "fx" ? +qty.toFixed(dec + 2) : Math.max(1, Math.floor(qty));
      const costR = (e.cd.costBps || 0) / 1e4, id = "T" + String(++seq).padStart(5, "0"); taken[q.k] = { id, qty, costR, risk$ }; active.set(q.k, { cls, symbol: sym, strat: e.cd.strat, sleeve: e.cd.sleeve || "trend" });
      fills.push({ id, t: q.t, sym, asset: cls, side: e.t.side > 0 ? "BUY" : "SELL SHORT", qty, px: e.t.entry, notional: qty * e.t.entry, fee: qty * e.t.entry * costR, realized: null, strat: e.cd.strat, tag: "open" });
      log.push({ t: q.t, lvl: "info", msg: `${e.t.side > 0 ? "BUY" : "SELL SHORT"} ${qty} ${sym} @ ${e.t.entry.toFixed(4)} · ${e.cd.strat} · stop ${e.t.stop0 != null ? e.t.stop0.toFixed(4) : "—"}` });
      if (!e.closed) { const unreal = (e.t.mark - e.t.entry) * e.t.side * qty; const ref = dKey(e.t.t0) >= dKey(e.cd.lastT || asOf) ? e.t.entry : (e.t.prevMark != null ? e.t.prevMark : e.t.entry);
        open.push({ id, sym, asset: cls, strat: e.cd.strat, side: e.t.side, qty, t0: e.t.t0, entry: e.t.entry, mark: e.t.mark, stop: e.t.stop, target: e.t.target, R: e.t.R, unreal, dayChg: (e.t.mark - ref) * e.t.side * qty, notional: qty * e.t.mark, risk$ }); }
    }
    const unreal = open.reduce((x, o) => x + o.unreal, 0), nav = eq + unreal;
    const lastDay = dKey(asOf); const realizedToday = closed.filter(x => dKey(x.t1) === lastDay).reduce((x, y) => x + y.pnl, 0);
    const gross = open.reduce((x, o) => x + o.notional, 0), net = open.reduce((x, o) => x + o.side * o.notional, 0);
    const wins = closed.filter(x => x.pnl > 0), losses = closed.filter(x => x.pnl <= 0); const gw = wins.reduce((x, y) => x + y.pnl, 0), gl = -losses.reduce((x, y) => x + y.pnl, 0);
    const curve = [{ t: start, eq: c.startEquity }]; let e2 = c.startEquity; for (const x of [...closed].sort((p, q) => p.t1 - q.t1)) { e2 += x.pnl; curve.push({ t: x.t1, eq: e2 }); }
    curve.push({ t: asOf, eq: nav });
    const byKey = (f) => { const m = {}; for (const x of closed) { const k = f(x); m[k] = m[k] || { realized: 0, unreal: 0, trades: 0, wins: 0 }; m[k].realized += x.pnl; m[k].trades++; if (x.pnl > 0) m[k].wins++; }
      for (const o of open) { const k = f(o); m[k] = m[k] || { realized: 0, unreal: 0, trades: 0, wins: 0 }; m[k].unreal += o.unreal; } return m; };
    return { haltActive: halts.some(h => h.to === Infinity), cfg: c, start, asOf, startEquity: c.startEquity, nav, cashEquity: eq, realized: eq - c.startEquity, unrealized: unreal, dayPnl: realizedToday + open.reduce((x, o) => x + o.dayChg, 0),
      realizedToday, gross, net, grossPct: gross / nav, netPct: net / nav, openRisk: open.reduce((x, o) => x + o.risk$, 0), halted,
      open, closed: closed.sort((p, q) => q.t1 - p.t1), fills: fills.sort((p, q) => q.t - p.t), log: log.sort((p, q) => q.t - p.t), curve,
      byStrategy: byKey(x => x.strat), byAsset: byKey(x => x.asset),
      stats: { trades: closed.length, winRate: closed.length ? wins.length / closed.length : 0, pf: gl > 0 ? gw / gl : (gw > 0 ? Infinity : 0), avgWin: wins.length ? gw / wins.length : 0, avgLoss: losses.length ? -gl / losses.length : 0,
        maxDD: maxDD(curve.map(x => x.eq)), days: (asOf - start) / 864e5 } };
  }
  const paperPortfolio = (cands, cfg = {}) => accountSim(cands, Object.assign({ start: cfg.paperStart }, cfg));
  // ---------------- live trading gate ----------------
  const LIVE_RULES = { minDays: 60, minTrades: 30, minPF: 1.2, maxDD: 0.10 };
  function liveReadiness(paper, broker) {
    const s = paper.stats; const checks = [
      ["Simulated track record ≥ " + LIVE_RULES.minDays + " days", s.days >= LIVE_RULES.minDays, s.days.toFixed(0) + " days"],
      ["Closed trades ≥ " + LIVE_RULES.minTrades, s.trades >= LIVE_RULES.minTrades, String(s.trades)],
      ["Profit factor ≥ " + LIVE_RULES.minPF, s.pf >= LIVE_RULES.minPF, fmt(s.pf)],
      ["Max drawdown ≤ " + LIVE_RULES.maxDD * 100 + "%", s.maxDD <= LIVE_RULES.maxDD, (s.maxDD * 100).toFixed(1) + "%"],
      ["Kill switch not triggered", !paper.halted, paper.halted ? "TRIGGERED" : "ok"],
      ["Broker adapter connected & tested", !!(broker && broker.connected), broker && broker.connected ? broker.name : "none connected"],
      ["Owner approval for live money", !!(broker && broker.ownerApproved), broker && broker.ownerApproved ? "approved" : "not given"] ];
    return { ready: checks.every(c => c[1]), checks };
  }

  const API = { carryTrades, IND, ASSET, STRATS, regimes, backtest, validate, refine, selectForInstrument, REFINEMENTS, subMetrics, monteCarlo, metrics, accountSim, paperPortfolio, liveReadiness, LIVE_RULES, DEFAULT_RISK, fmt };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.GTI = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
