// Global Trader Intelligence — research library (Phase 1–5 output)
// Evidence labels:
//   DISCLOSED   = stated by the trader (book, interview, own blog) — cited
//   SECONDARY   = consistent across multiple secondary write-ups of the trader's own material; primary not re-read here
//   INFERRED    = our reconstruction to make the rule testable; NOT attributable to the trader
//   MISSING     = not publicly available; we did not guess
(function (root) {
  const RESEARCH = {
    updated: "2026-12-10",
    note: "Rules below are what can be traced to sources. INFERRED parts are our implementation choices and are not the trader's rules. Videos were not watched; sources are books, publisher pages, the trader's own sites/blogs and secondary write-ups.",

    traders: [
      { id: "minervini", name: "Mark Minervini", country: "USA", style: "Swing / position momentum (growth stocks)", instruments: "US equities", timeframe: "Daily/weekly, days–months",
        method: "SEPA: Stage-2 Trend Template filter + low-risk pivot entries (VCP), tight stops", sourceQuality: "High (own books)", status: "Rulebook built · backtestable (proxy)",
        sources: [
          { t: "Trade Like a Stock Market Wizard (McGraw-Hill, 2013)", u: "https://www.investing.com/analysis/book-review:-trade-like-a-stock-market-wizard-166101" },
          { t: "Publisher bio — 1997 US Investing Championship", u: "https://www.abebooks.co.uk/author/b00bn1x6ry/mark-minervini" },
          { t: "Trend Template criteria (TrendSpider scan transcription)", u: "https://trendspider.com/trading-tools-store/scanners/682f8f-minervini-trend-template/" } ] },
      { id: "raschke", name: "Linda Bradford Raschke", country: "USA", style: "Short-term swing & day trading, futures", instruments: "S&P futures, commodities, FX", timeframe: "Intraday–days",
        method: "Pattern-based short-term setups (Holy Grail, Turtle Soup, 80-20), ADX/EMA, 2-period ROC, Keltner/ATR", sourceQuality: "High (Street Smarts; own site)", status: "Rulebook built · backtestable",
        sources: [
          { t: "Street Smarts (with L. Connors, 1995) — via MQL5 summary", u: "https://Mql5.com/en/blogs/post/393001" },
          { t: "Stocks & Commodities interview (her site)", u: "https://lindaraschke.net/wp-content/uploads/2026/01/Discerning-trader.pdf" },
          { t: "Wikipedia profile", u: "https://EN.wikipedia.com/wiki/Linda_Bradford_Raschke" } ] },
      { id: "dennis", name: "Richard Dennis / William Eckhardt (Turtles)", country: "USA", style: "Systematic trend following", instruments: "Diversified futures", timeframe: "Daily, weeks–months",
        method: "Donchian 20/55-day breakouts, N (ATR) based sizing, 2N stop, 10/20-day exits", sourceQuality: "High (Original Turtle Rules, Curtis Faith)", status: "Rulebook built · backtestable",
        sources: [
          { t: "Original Turtle Rules summary (MQL5 implementation article)", u: "https://www.mql5.com/en/forum/513829" },
          { t: "TrendSpider rule summary", u: "https://trendspider.com/learning-center/richard-dennis-turtle-trading-strategy/" } ] },
      { id: "connors", name: "Larry Connors (with Cesar Alvarez)", country: "USA", style: "Systematic short-term mean reversion", instruments: "US stocks, ETFs, indices", timeframe: "Daily, 2–5 days",
        method: "RSI(2) pullbacks above the 200-day SMA, exit on close above 5-day SMA", sourceQuality: "High (published, quantified)", status: "Rulebook built · backtestable",
        sources: [
          { t: "StockCharts ChartSchool — RSI(2)", u: "https://chartschool.stockcharts.com/table-of-contents/trading-strategies-and-models/trading-strategies/rsi-2" },
          { t: "Short Term Trading Strategies That Work (2008) — summary", u: "https://backtest.substack.com/p/the-2-period-rsi-a-simple-system" } ] },
      { id: "williams", name: "Larry Williams", country: "USA", style: "Short-term futures trading", instruments: "Index & commodity futures", timeframe: "Daily, 1 day",
        method: "Volatility breakout: open ± k × prior range", sourceQuality: "Medium (concept well documented; exact params vary by book)", status: "Rulebook built · backtestable",
        sources: [
          { t: "LuxAlgo — volatility breakout definition", u: "https://www.luxalgo.com/library/concept/volatility-breakout/" } ] },
      { id: "bonde", name: "Pradeep Bonde (Stockbee)", country: "India-born, US-based", style: "Short-term momentum swing", instruments: "US equities", timeframe: "Daily, 3–5 days",
        method: "Momentum Burst (4% breakout on rising volume after consolidation), Episodic Pivots", sourceQuality: "High (own blog)", status: "Rulebook built · backtestable",
        sources: [
          { t: "Stockbee — momentum burst basics (own blog, 2014)", u: "https://stockbee.blogspot.com/2014/01/how-to-identify-good-momentum-burst-and.html" },
          { t: "Stockbee — A-quality setup (own blog)", u: "https://stockbee.blogspot.com/2014/01/how-to-identify-a-quality-setup.html" } ] },
      { id: "brooks", name: "Al Brooks", country: "USA", style: "Discretionary intraday price action", instruments: "E-mini S&P, FX, stocks", timeframe: "5-min intraday",
        method: "Bar-by-bar reading: trends, trading ranges, reversals", sourceQuality: "High (4 Wiley books)", status: "Library only — discretionary, not codable without heavy inference",
        sources: [ { t: "Brooks Trading Course — books", u: "https://www.brookstradingcourse.com/price-action-trading-books/" } ] },
      { id: "grimes", name: "Adam Grimes", country: "USA", style: "Discretionary swing with quantitative grounding", instruments: "Futures, equities, FX", timeframe: "Intraday–multi-month",
        method: "Pullbacks in trends, failure tests, Keltner-based structure", sourceQuality: "High (book + public research)", status: "Queued for rule extraction",
        sources: [ { t: "The Art & Science of Technical Analysis — author bio", u: "https://www.abebooks.com/Art-Science-Technical-Analysis-Market-Structure/30284430615/bd" } ] },
      { id: "hougaard", name: "Tom Hougaard", country: "UK", style: "High-stake index day trading", instruments: "DAX, FTSE, Dow (spread bets)", timeframe: "Intraday",
        method: "Psychology-first; publisher states the book is not a method", sourceQuality: "Medium", status: "Library only — no codable entry rules disclosed",
        sources: [ { t: "Pan Macmillan — Best Loser Wins", u: "https://www.panmacmillan.com/authors/tom-hougaard/best-loser-wins/9780857198228" } ] },
      { id: "kedia", name: "Vijay Kedia", country: "India", style: "Long-term investor (not a trader)", instruments: "Indian small/mid caps", timeframe: "Years",
        method: "SMILE: Small size, Medium experience, Large aspiration, Extra-large market potential", sourceQuality: "High (many interviews)", status: "Excluded from trading rules — investing methodology",
        sources: [ { t: "Value Research — How to invest like Vijay Kedia", u: "https://www.valueresearchonline.com/stories/54019/how-to-invest-like-vijay-kedia/" } ] },
      // Phase-1 directory entries not yet researched (no rules extracted, nothing invented)
      ...[
        ["ptj","Paul Tudor Jones","USA","Global macro, discretionary"],["druck","Stanley Druckenmiller","USA","Global macro"],["soros","George Soros","Hungary/USA","Global macro"],
        ["seykota","Ed Seykota","USA","Systematic trend following"],["kovner","Bruce Kovner","USA","Global macro"],["marcus","Michael Marcus","USA","Commodities, discretionary"],
        ["darvas","Nicolas Darvas","Hungary/USA","Box breakout (historical)"],["livermore","Jesse Livermore","USA","Speculator (historical)"],["henry","John W. Henry","USA","Systematic trend following"],
        ["dalio","Ray Dalio","USA","Systematic macro (investor)"],["simons","Jim Simons / Renaissance","USA","Quant (undisclosed)"],["cohen","Steve Cohen","USA","Discretionary equity"],
        ["lipschutz","Bill Lipschutz","USA","FX macro"],["schwartz","Marty Schwartz","USA","Index futures, short-term"],["douglas","Mark Douglas","USA","Trading psychology (educator)"],
        ["elder","Alexander Elder","USA","Triple Screen swing"],["shannon","Brian Shannon","USA","Multi-timeframe, AVWAP"],["smb","SMB Capital","USA","Prop day trading"],
        ["rj","Rakesh Jhunjhunwala","India","Investor (historical)"],["damani","Radhakishan Damani","India","Investor"],["kacholia","Ashish Kacholia","India","Investor"],
        ["porinju","Porinju Veliyath","India","Investor/fund manager"],["kamath","Nithin Kamath","India","Broker founder (ex-trader)"],["bajaj","Vivek Bajaj","India","Educator / platform"],
        ["thakur","Anish Singh Thakur","India","Educator (options)"],["minglani","Sunil Minglani","India","Educator (technical)"]
      ].map(([id,name,country,style]) => ({ id, name, country, style, instruments: "—", timeframe: "—", method: "Not yet researched", sourceQuality: "—", status: "Queued (Phase 2)", sources: [] }))
    ],

    // Strategy rulebooks. `engineId` links to engine.js implementation.
    strategies: [
      { engineId: "turtle1", name: "Turtle System 1 (20/10)", trader: "dennis", type: "Trend following / breakout", timeframe: "Daily", holding: "Weeks", original: "Futures (diversified)", regime: ["trend_up","trend_down","high_vol"],
        compat: { futures: "original", fx: "original (currency futures)", crypto: "alternative — test", us_equity: "alternative — test (long only)", india_equity: "alternative — test (long only)", options: "no" },
        entry: [ ["Buy when price exceeds the 20-day high; short below the 20-day low", "DISCLOSED"], ["Skip a System-1 signal if the last System-1 breakout would have been a winner", "DISCLOSED"], ["Entry filled at next open (daily-bar approximation of a stop order)", "INFERRED"] ],
        stop: [ ["Initial stop 2N from entry, N = 20-day ATR", "DISCLOSED"] ],
        target: [ ["No profit target; exit on 10-day opposite breakout", "DISCLOSED"] ],
        sizing: [ ["Unit = 1% of equity ÷ N (dollar volatility)", "DISCLOSED"], ["Pyramiding up to 4 units at ½N not implemented", "INFERRED (simplification)"] ],
        avoid: [ ["No discretionary filter in original; engine disables in 'range' regime only for the regime-gated variant", "INFERRED"] ],
        missing: ["Exact portfolio of markets & correlation unit limits per market group (partially public)"] },
      { engineId: "turtle2", name: "Turtle System 2 (55/20)", trader: "dennis", type: "Trend following / breakout", timeframe: "Daily", holding: "Weeks–months", original: "Futures (diversified)", regime: ["trend_up","trend_down","high_vol"],
        compat: { futures: "original", fx: "original", crypto: "alternative — test", us_equity: "alternative — test", india_equity: "alternative — test", options: "no" },
        entry: [ ["55-day breakout, every signal taken", "DISCLOSED"] ], stop: [ ["2N stop", "DISCLOSED"] ], target: [ ["Exit on 20-day opposite breakout", "DISCLOSED"] ],
        sizing: [ ["1% equity per N", "DISCLOSED"] ], avoid: [], missing: [] },
      { engineId: "holygrail", name: "Holy Grail (ADX + 20 EMA pullback)", trader: "raschke", type: "Trend pullback", timeframe: "Daily (also intraday)", holding: "Days", original: "Futures / stocks", regime: ["trend_up","trend_down"],
        compat: { futures: "original", us_equity: "original", fx: "alternative — test", crypto: "alternative — test", india_equity: "alternative — test", options: "no" },
        entry: [ ["14-period ADX above 30 (strong trend)", "SECONDARY"], ["Price pulls back to touch the 20-period EMA", "SECONDARY"], ["Buy stop above the high of the bar that touched the EMA (mirror for shorts)", "SECONDARY"] ],
        stop: [ ["Below the low of the touch bar", "INFERRED"] ],
        target: [ ["Retest of the recent swing high (20-bar high)", "SECONDARY"], ["Time exit after 10 bars if neither hit", "INFERRED"] ],
        sizing: [ ["Risk 1% of equity per trade", "INFERRED"] ], avoid: [ ["ADX < 30 — no trade", "SECONDARY"] ], missing: ["Raschke's own position sizing", "Exact stop placement in Street Smarts not re-read here"] },
      { engineId: "rsi2", name: "RSI(2) mean reversion", trader: "connors", type: "Mean reversion", timeframe: "Daily", holding: "2–5 days", original: "US stocks / ETFs / indices", regime: ["trend_up","range","low_vol"],
        compat: { us_equity: "original", india_equity: "alternative — test", futures: "alternative (index futures) — test", crypto: "alternative — test", fx: "weak fit", options: "no" },
        entry: [ ["Close above 200-day SMA", "DISCLOSED"], ["RSI(2) closes below 5 (10 also published)", "DISCLOSED"], ["Buy on the close", "DISCLOSED"] ],
        stop: [ ["No stop in the original research (Connors found stops reduced results)", "DISCLOSED"], ["Engine adds a catastrophe stop at 3×ATR(14) — disable to test the original", "INFERRED"] ],
        target: [ ["Exit on close above the 5-day SMA", "DISCLOSED"] ],
        sizing: [ ["Fixed fraction of equity (not specified per trade in summaries)", "INFERRED"] ], avoid: [ ["Price below 200-day SMA (longs)", "DISCLOSED"] ], missing: [] },
      { engineId: "williams_vb", name: "Volatility breakout (open + k × range)", trader: "williams", type: "Breakout / range expansion", timeframe: "Daily (day trade)", holding: "Intraday → close", original: "Index & commodity futures", regime: ["high_vol","trend_up","trend_down"],
        compat: { futures: "original", us_equity: "alternative — test (index ETFs)", crypto: "alternative — test", fx: "alternative — test", india_equity: "alternative — test", options: "no" },
        entry: [ ["Buy stop at today's open + k × yesterday's range", "DISCLOSED (concept)"], ["k = 0.6", "SECONDARY (published values 0.5–0.6)"] ],
        stop: [ ["Stop at open − 0.5 × range", "INFERRED"] ],
        target: [ ["Exit at the session close (or next open)", "SECONDARY"] ], sizing: [ ["Risk 1% of equity", "INFERRED"] ], avoid: [], missing: ["Williams' day-of-week / trend filters differ by book"] },
      { engineId: "minervini_tt", name: "Trend Template + pivot breakout (SEPA proxy)", trader: "minervini", type: "Momentum / breakout", timeframe: "Daily", holding: "Weeks–months", original: "US growth stocks", regime: ["trend_up"],
        compat: { us_equity: "original", india_equity: "alternative — test", crypto: "weak fit — test", futures: "no", fx: "no", options: "no" },
        entry: [ ["Price > 150 & 200 SMA; 150 SMA > 200 SMA; 200 SMA rising ≥ 1 month; 50 SMA > 150 & 200; price > 50 SMA; ≥ 30% above 52-wk low; within 25% of 52-wk high", "DISCLOSED"],
                 ["RS rank ≥ 70 replaced by: 6-month return above benchmark's", "INFERRED"],
                 ["VCP pivot proxied by close above the 20-day high after a contraction (10-day ATR < 50-day ATR)", "INFERRED"] ],
        stop: [ ["Max ~7–8% below entry (Minervini caps at 10%)", "SECONDARY"] ],
        target: [ ["Exit on close below 50 SMA; move stop to breakeven after +2R", "INFERRED"] ], sizing: [ ["Risk 1% of equity", "INFERRED"] ],
        avoid: [ ["Stocks failing any Trend Template criterion", "DISCLOSED"] ], missing: ["Fundamental (EPS/sales acceleration) screens — not in price data", "Exact VCP definition"] },
      { engineId: "momburst", name: "Momentum Burst (4% breakout)", trader: "bonde", type: "Momentum / breakout", timeframe: "Daily", holding: "3–5 days", original: "US equities", regime: ["trend_up","high_vol"],
        compat: { us_equity: "original", india_equity: "alternative — test", crypto: "weak fit (4% is normal noise)", futures: "no", fx: "no", options: "no" },
        entry: [ ["Close ≥ 4% above prior close", "DISCLOSED"], ["Volume higher than prior day", "DISCLOSED"], ["Close in top 30% of the day's range", "SECONDARY"], ["Day before breakout is narrow range or down", "DISCLOSED"], ["Enter next open", "INFERRED"] ],
        stop: [ ["Below breakout-day low", "INFERRED"] ], target: [ ["Exit after 3–5 days (burst duration)", "DISCLOSED (3–5 day bursts)"] ],
        sizing: [ ["Risk 1% of equity", "INFERRED"] ], avoid: [ ["Stock already in a momentum burst during prior 3 days", "DISCLOSED"] ], missing: ["Market breadth filter Bonde uses ('market monitor') — not implemented"] },
      { engineId: null, name: "Opening Range Breakout (Crabel)", trader: "—", type: "Intraday breakout", timeframe: "5-min", holding: "Intraday", original: "Futures", regime: ["high_vol"],
        compat: { futures: "original", us_equity: "alternative", india_equity: "alternative (Nifty)", crypto: "no session open", fx: "weak", options: "no" },
        entry: [ ["Needs intraday history — UNVALIDATED", "—"] ], stop: [], target: [], sizing: [], avoid: [], missing: ["Intraday data pipeline (Phase 7b)"] },
      { engineId: null, name: "Options strategies (covered calls, spreads, condors)", trader: "—", type: "Options / volatility", timeframe: "Days–weeks", holding: "To expiry", original: "Options", regime: ["range","low_vol"],
        compat: { options: "original" }, entry: [ ["No researched trader disclosed codable options rules yet — UNVALIDATED", "—"] ], stop: [], target: [], sizing: [], avoid: [], missing: ["Historical options chains + IV (Alpha Vantage HISTORICAL_OPTIONS, premium)"] }
    ],

    comparisons: [
      { pair: "Turtle (Dennis/Eckhardt) vs Minervini", similar: "Both buy strength near highs, cut losers fast", diff: "Turtles: fully mechanical, any futures market, long & short, wide 2N stops. Minervini: stock-specific, fundamentals + discretionary VCP read, tight % stops.", reproducible: "Turtle — every rule is disclosed" },
      { pair: "Raschke Holy Grail vs Connors RSI(2)", similar: "Both buy pullbacks inside an established trend", diff: "Holy Grail needs ADX > 30 and a stop-order trigger; RSI(2) buys extreme short-term oversold on the close with no stop.", reproducible: "RSI(2) — fully quantified by its authors" },
      { pair: "Williams volatility breakout vs Bonde Momentum Burst", similar: "Both trade range expansion", diff: "Williams: intraday, exits same day, futures. Bonde: holds 3–5 days, needs prior consolidation and volume.", reproducible: "Williams (mechanical), Bonde partly (setup quality is judged)" }
    ]
  };
  if (typeof module !== "undefined" && module.exports) module.exports = RESEARCH; else root.RESEARCH = RESEARCH;
})(typeof globalThis !== "undefined" ? globalThis : this);
