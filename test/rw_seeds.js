const G=require('../src/engine.js');
function rw(seed){let s=seed;const r=()=>(s=(s*16807)%2147483647)/2147483647;const b=[];let p=100,t=0;for(let i=0;i<4000;i++){const o=p;let h=o,l=o;for(let k=0;k<78;k++){p*=1+(r()-0.5)*0.0025;h=Math.max(h,p);l=Math.min(l,p)}b.push({t:t+=864e5,o,h,l,c:p,v:1e6*(1+r())})}return b}
const acc={};for(let sd=1;sd<=12;sd++){const b=rw(sd*7919);for(const id of ['turtle1','turtle2','holygrail','rsi2','williams_vb']){const m=G.backtest(b,id,{asset:'futures',costBps:0}).metrics;(acc[id]=acc[id]||[]).push(m.expectancyR)}}
for(const[k,v]of Object.entries(acc)){const mu=v.reduce((a,b)=>a+b)/v.length;const sd=Math.sqrt(v.reduce((a,b)=>a+(b-mu)**2,0)/v.length);console.log(k.padEnd(12),'mean expR',mu.toFixed(3),'±',(sd/Math.sqrt(v.length)).toFixed(3))}
