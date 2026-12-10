// Bias check: bars built from a true intraday random walk -> breakout/mean-reversion edges should be ~0 with zero costs
const G=require('../src/engine.js');let s=99;const r=()=>(s=(s*16807)%2147483647)/2147483647;
const b=[];let p=100,t=0;for(let i=0;i<6000;i++){const o=p;let h=o,l=o;for(let k=0;k<78;k++){p*=1+(r()-0.5)*0.0025;h=Math.max(h,p);l=Math.min(l,p)}b.push({t:t+=864e5,o,h,l,c:p,v:1e6*(1+r())})}
for(const id of Object.keys(G.STRATS)){const x=G.backtest(b,id,{asset:'futures',costBps:0});const m=x.metrics;console.log(id.padEnd(13),'trades',String(m.trades).padStart(5),'PF',G.fmt(m.profitFactor),'expR',m.expectancyR.toFixed(3),'WR',(m.winRate*100).toFixed(0)+'%')}
