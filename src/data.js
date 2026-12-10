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
// Cached loader: full history once, then incremental (compact) merges.
async function load(sym, asset, dir) {
  const f = path.join(dir, sym.replace(/[^A-Za-z0-9._-]/g, "_") + ".json"); let cache = null;
  try { cache = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) {}
  const full = !cache || !cache.bars || cache.bars.length < 300;
  const fn = asset === "crypto" ? cryptoDaily : asset === "fx" ? fxDaily : equityDaily;
  try { const got = await fn(sym, full); let bars = got.bars;
    if (!full) { const m = new Map(cache.bars.map(b => [b.t, b])); for (const b of bars) m.set(b.t, b); bars = [...m.values()].sort((a, b) => a.t - b.t);
      if (got.source.includes("adjusted") && !got.source.includes("unadjusted")) { // a split/dividend inside the compact window shifts history: refetch full
        const ov = got.bars[0], old = cache.bars.find(b => b.t === ov.t); if (old && Math.abs(old.c / ov.c - 1) > 0.002) bars = (await fn(sym, true)).bars; } }
    const out = { sym, asset, source: got.source, updated: Date.now(), bars }; fs.writeFileSync(f, JSON.stringify(out)); return out;
  } catch (e) { if (cache) return Object.assign(cache, { stale: true, error: String(e.message || e) }); throw e; }
}
module.exports = { load };
