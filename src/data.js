// Market data adapters (Node 18+, global fetch). Keys come from environment variables only.
const fs = require("fs"), path = require("path");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AV = "https://www.alphavantage.co/query";
let lastAV = 0;
async function av(params) {
  const key = process.env.ALPHAVANTAGE_API_KEY; if (!key) throw new Error("ALPHAVANTAGE_API_KEY not set");
  const wait = Number(process.env.AV_MIN_INTERVAL_MS || 900) - (Date.now() - lastAV); if (wait > 0) await sleep(wait); lastAV = Date.now();
  const url = AV + "?" + new URLSearchParams(Object.assign({ apikey: key }, params));
  const r = await fetch(url); const j = await r.json();
  if (j.Note || j.Information || j["Error Message"]) throw new Error("Alpha Vantage: " + (j.Note || j.Information || j["Error Message"]).slice(0, 160));
  return j;
}
function parseAV(series, adjusted) {
  return Object.entries(series).map(([d, x]) => {
    const c = +x["4. close"], ac = adjusted ? +x["5. adjusted close"] : c, f = c ? ac / c : 1;
    return { t: Date.parse(d + "T00:00:00Z"), o: +x["1. open"] * f, h: +x["2. high"] * f, l: +x["3. low"] * f, c: ac, v: +(x[adjusted ? "6. volume" : "5. volume"] || 0) };
  }).sort((a, b) => a.t - b.t);
}
async function equityDaily(sym, full) {
  try { const j = await av({ function: "TIME_SERIES_DAILY_ADJUSTED", symbol: sym, outputsize: full ? "full" : "compact" });
    return { bars: parseAV(j["Time Series (Daily)"], true), source: "alphavantage:adjusted" }; }
  catch (e) { const j = await av({ function: "TIME_SERIES_DAILY", symbol: sym, outputsize: full ? "full" : "compact" });
    return { bars: parseAV(j["Time Series (Daily)"], false), source: "alphavantage:unadjusted (splits not adjusted!)" }; }
}
async function fxDaily(pair, full) {
  const j = await av({ function: "FX_DAILY", from_symbol: pair.slice(0, 3), to_symbol: pair.slice(3), outputsize: full ? "full" : "compact" });
  const s = j["Time Series FX (Daily)"]; return { bars: Object.entries(s).map(([d, x]) => ({ t: Date.parse(d + "T00:00:00Z"), o: +x["1. open"], h: +x["2. high"], l: +x["3. low"], c: +x["4. close"], v: 0 })).sort((a, b) => a.t - b.t), source: "alphavantage:fx" };
}
async function cryptoDaily(sym, full) {
  const hosts = ["https://data-api.binance.vision", "https://api.binance.com"]; const want = full ? 3000 : 400;
  for (const h of hosts) { try { let end = Date.now(), out = [];
      while (out.length < want) { const r = await fetch(`${h}/api/v3/klines?symbol=${sym}USDT&interval=1d&limit=1000&endTime=${end}`); if (!r.ok) throw new Error(h + " " + r.status);
        const k = await r.json(); if (!k.length) break; out = k.map(x => ({ t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5] })).concat(out); end = k[0][0] - 1; if (k.length < 1000) break; }
      const now = Date.now(); return { bars: out.filter(b => b.t + 864e5 <= now), source: "binance" }; } catch (e) { /* try next */ } }
  // fallback: Coinbase Exchange (300 candles per request)
  let end = Math.floor(Date.now() / 1000), out = []; const want2 = full ? 3000 : 400;
  while (out.length < want2) { const st = end - 300 * 86400;
    const r = await fetch(`https://api.exchange.coinbase.com/products/${sym}-USD/candles?granularity=86400&start=${new Date(st * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`, { headers: { "User-Agent": "gti" } });
    if (!r.ok) throw new Error("coinbase " + sym + " " + r.status); const k = await r.json(); if (!k.length) break;
    out = k.map(x => ({ t: x[0] * 1000, l: x[1], h: x[2], o: x[3], c: x[4], v: x[5] })).concat(out); end = st; await sleep(350); }
  const seen = new Set(); out = out.filter(b => !seen.has(b.t) && seen.add(b.t)).sort((a, b) => a.t - b.t); const now = Date.now();
  return { bars: out.filter(b => b.t + 864e5 <= now), source: "coinbase" };
}
async function yahooDaily(sym) {
  const hosts = ["https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com", "https://query1.finance.yahoo.com", "https://query2.finance.yahoo.com"]; let last;
  for (let a = 0; a < hosts.length; a++) { const h = hosts[a]; await sleep(a ? 4000 * a : 1200); try {
      const r = await fetch(`${h}/v8/finance/chart/${encodeURIComponent(sym)}?period1=946684800&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div%2Csplit&includeAdjustedClose=true`, { headers: { "User-Agent": "Mozilla/5.0 (gti-research)" } });
      if (!r.ok) throw new Error("yahoo " + r.status); const j = await r.json(); const res = j.chart && j.chart.result && j.chart.result[0]; if (!res) throw new Error("yahoo: no result");
      const q = res.indicators.quote[0], adj = (res.indicators.adjclose && res.indicators.adjclose[0].adjclose) || q.close; const out = [];
      for (let i = 0; i < res.timestamp.length; i++) { const c = q.close[i], a = adj[i]; if ([q.open[i], q.high[i], q.low[i], c, a].some(v => v == null || !(v > 0))) continue; const f = a / c;
        out.push({ t: Math.floor(res.timestamp[i] / 86400) * 864e5, o: q.open[i] * f, h: q.high[i] * f, l: q.low[i] * f, c: a, v: q.volume[i] || 0 }); }
      const now = Date.now(), dedup = new Map(out.map(b => [b.t, b])); // drop today's still-forming bar
      return { bars: [...dedup.values()].sort((a, b) => a.t - b.t).filter(b => b.t + 864e5 <= now), source: "yahoo:adjusted" };
    } catch (e) { last = e; } }
  throw last;
}
// Cached loader: full history once, then incremental (compact) merges.
async function load(sym, asset, dir) {
  const f = path.join(dir, sym.replace(/[^A-Za-z0-9._-]/g, "_") + ".json"); let cache = null;
  try { cache = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) {}
  if (process.env.GTI_OFFLINE && cache) return cache; // local testing from the committed cache
  const full = !cache || !cache.bars || cache.bars.length < 300;
  // Yahoo for stocks / ETFs / India (full adjusted history, no key); Alpha Vantage for FX; Binance/Coinbase for crypto.
  // Alpha Vantage equities remain as a fallback (free keys: 25 calls/day, compact only).
  if (asset !== "crypto" && asset !== "fx") { try { const y = await yahooDaily(sym); const out = { sym, asset, source: y.source, updated: Date.now(), bars: y.bars };
      if (out.bars.length >= 300) { fs.writeFileSync(f, JSON.stringify(out)); return out; } throw new Error("only " + out.bars.length + " bars"); } catch (e) { if (cache) return Object.assign(cache, { stale: true, error: String(e.message || e) }); throw new Error("Yahoo unavailable: " + (e.message || e)); } }
  const fn = asset === "crypto" ? cryptoDaily : asset === "fx" ? fxDaily : equityDaily;
  if (cache && !full && asset === "fx" && Date.now() - (cache.updated || 0) < 6 * 3600e3) return cache;
  try { const got = await fn(sym, full); let bars = got.bars;
    if (!full) { const m = new Map(cache.bars.map(b => [b.t, b])); for (const b of bars) m.set(b.t, b); bars = [...m.values()].sort((a, b) => a.t - b.t);
      if (got.source.includes("adjusted") && !got.source.includes("unadjusted")) { // a split/dividend inside the compact window shifts history: refetch full
        const ov = got.bars[0], old = cache.bars.find(b => b.t === ov.t); if (old && Math.abs(old.c / ov.c - 1) > 0.002) bars = (await fn(sym, true)).bars; } }
    const out = { sym, asset, source: got.source, updated: Date.now(), bars }; fs.writeFileSync(f, JSON.stringify(out)); return out;
  } catch (e) { if (cache) return Object.assign(cache, { stale: true, error: String(e.message || e) }); throw e; }
}
// Perpetual funding history (8-hour rates). Binance first; Binance blocks US-hosted runners (HTTP 451), so fall back to
// BitMEX (8h funding, long history) and then Hyperliquid (hourly funding, summed into 8h buckets).
async function funding(sym, dir) { const f = path.join(dir, "FUND_" + sym + ".json"); let c = []; try { c = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) {}
  if (process.env.GTI_OFFLINE && c.length) return c;
  const since = c.length ? c[c.length - 1].t + 1 : Date.UTC(2019, 8, 1); let add = [], src = null, errs = [];
  try { let st = since; for (let k = 0; k < 30; k++) { const r = await fetch(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=${sym}USDT&startTime=${st}&limit=1000`); if (!r.ok) throw new Error("binance " + r.status);
      const j = await r.json(); if (!j.length) break; j.forEach(x => add.push({ t: +x.fundingTime, r: +x.fundingRate })); st = +j[j.length - 1].fundingTime + 1; if (j.length < 1000) break; await sleep(250); } src = "binance"; }
  catch (e) { errs.push(e.message); add = []; }
  if (!src) { const bm = { BTC: "XBTUSD", ETH: "ETHUSD", SOL: "SOLUSD", XRP: "XRPUSD", BNB: "BNBUSD", DOGE: "DOGEUSD" }[sym];
    if (bm) try { let st = since; for (let k = 0; k < 40; k++) { const r = await fetch(`https://www.bitmex.com/api/v1/funding?symbol=${bm}&count=500&reverse=false&startTime=${new Date(st).toISOString()}`); if (!r.ok) throw new Error("bitmex " + r.status);
        const j = await r.json(); if (!j.length) break; j.forEach(x => add.push({ t: Date.parse(x.timestamp), r: +x.fundingRate })); st = Date.parse(j[j.length - 1].timestamp) + 1; if (j.length < 500) break; await sleep(2200); } src = "bitmex"; }
      catch (e) { errs.push(e.message); add = []; } }
  if (!src) try { let st = since; const hourly = []; for (let k = 0; k < 80; k++) { const r = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "fundingHistory", coin: sym, startTime: st }) });
      if (!r.ok) throw new Error("hyperliquid " + r.status); const j = await r.json(); if (!j.length) break; j.forEach(x => hourly.push({ t: +x.time, r: +x.fundingRate })); st = +j[j.length - 1].time + 1; if (j.length < 500) break; await sleep(300); }
    const B = new Map(); for (const h of hourly) { const k = Math.floor(h.t / 288e5) * 288e5; B.set(k, (B.get(k) || 0) + h.r); } add = [...B.entries()].map(([t, r]) => ({ t, r })).sort((x, y) => x.t - y.t); src = "hyperliquid"; }
    catch (e) { errs.push(e.message); }
  if (!add.length && !c.length) throw new Error("funding unavailable: " + errs.join("; "));
  const out = c.concat(add.filter(x => !c.length || x.t > c[c.length - 1].t)); fs.writeFileSync(f, JSON.stringify(out)); return out; }
module.exports = { load, funding };
