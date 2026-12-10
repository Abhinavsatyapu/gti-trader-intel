// Synthetic OHLCV with alternating trend/range/vol regimes (deterministic) for engine tests
function synth(n=3000, seed=42, start=100){let s=seed;const r=()=>(s=(s*16807)%2147483647)/2147483647;const g=()=>{let u=0;for(let k=0;k<6;k++)u+=r();return (u-3)/Math.sqrt(0.5)};
const out=[];let p=start,t=Date.UTC(2014,0,1);for(let i=0;i<n;i++){const phase=Math.floor(i/250)%4;const drift=[0.0012,0,-0.001,0.0003][phase];const vol=[0.012,0.009,0.02,0.015][phase];
const o=p*(1+g()*vol*0.2);const c=o*(1+drift+g()*vol);const h=Math.max(o,c)*(1+Math.abs(g())*vol*0.5);const l=Math.min(o,c)*(1-Math.abs(g())*vol*0.5);
out.push({t,o,h,l,c,v:1e6*(1+r())});p=c;t+=864e5;}return out}
module.exports={synth};
