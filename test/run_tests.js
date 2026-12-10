const G=require('../src/engine.js');const {synth}=require('./synth.js');let fail=0;const ok=(c,m)=>{if(!c){fail++;console.log('FAIL',m)}else console.log('ok  ',m)};
// indicator sanity
const c=[44.34,44.09,44.15,43.61,44.33,44.83,45.10,45.42,45.84,46.08,45.89,46.03,45.61,46.28,46.28];
const r=G.IND.rsi(c,14);ok(Math.abs(r[14]-70.53)<0.6,'RSI(14) Wilder ~70.5 got '+r[14].toFixed(2));
ok(G.IND.sma([1,2,3,4],2)[3]===3.5,'SMA');
const b=synth();
// no-lookahead: results on bars[0..k] must equal results on full data for trades closed before k
for(const id of Object.keys(G.STRATS)){const full=G.backtest(b,id,{asset:'futures'});const k=2000;const part=G.backtest(b.slice(0,k),id,{asset:'futures'});
 const fullBefore=full.trades.filter(t=>t.t1<b[k-1].t).map(t=>t.entry.toFixed(6)+t.exit.toFixed(6)).join();const partClosed=part.trades.filter(t=>t.t1<b[k-1].t).map(t=>t.entry.toFixed(6)+t.exit.toFixed(6)).join();
 ok(fullBefore===partClosed,`no look-ahead ${id} (${full.trades.length} trades, PF ${G.fmt(full.metrics.profitFactor)}, WR ${(full.metrics.winRate*100).toFixed(0)}%, DD ${(full.metrics.maxDD*100).toFixed(1)}%)`);
 ok(full.trades.every(t=>t.t1>=t.t0),`exit after entry ${id}`);
 ok(full.trades.every(t=>isFinite(t.R)),`finite R ${id}`);}
// long-only respected
const eq=G.backtest(b,'turtle1',{asset:'us_equity'});ok(eq.trades.every(t=>t.side>0),'us_equity long only');
// validation + paper
const v=G.validate(b,'turtle2',{asset:'futures'});ok(['VALIDATED','MARGINAL','FAILED','INSUFFICIENT'].includes(v.verdict),'validate verdict '+v.verdict+' '+v.reasons.join('; '));
const cands=['turtle1','rsi2','holygrail'].map(s=>{const x=G.backtest(b,s,{asset:'futures'});return{key:s,symbol:'SYN',asset:'futures',strat:s,trades:x.trades,open:x.open,enabled:true}});
const pp=G.paperPortfolio(cands,{paperStart:b[2500].t});ok(pp.closed.length>0,'paper trades '+pp.closed.length+' eq '+pp.nav.toFixed(0)+' fills '+pp.fills.length+' unreal '+pp.unrealized.toFixed(0));
ok(pp.closed.every((t,i,a)=>!a.some((u,j)=>j!==i&&u.sym===t.sym&&u.t0<t.t1&&t.t0<u.t1)),'no overlapping positions same symbol');
const lr=G.liveReadiness(pp,null);ok(lr.ready===false,'live locked without broker');
// dashboard script must parse
{const fs=require('fs'),vm=require('vm');const h=fs.readFileSync(__dirname+'/../src/dashboard.html','utf8');const js=h.slice(h.indexOf('<script>')+8,h.lastIndexOf('</script>')).replace('__AUTH__','{}');
 let okp=true;try{new vm.Script(js)}catch(e){okp=false;console.log(e.message)}ok(okp,'dashboard script parses')}
console.log(fail?`${fail} FAILED`:'ALL PASS');process.exit(fail?1:0);
