// Rounded landmarks from the 5 s snapshots in Malekbennabi3/CS2_MAJOR
// (Apache 2.0). First frag is interval-censored. Plant times are in seconds.
// Order: first kill p10/50/90, plant p10/50/90, plant frequency, A share.
const landmarks = {
  Ancient: [[15,25,70],[34,64,101],.61,.46],
  Anubis: [[15,40,75],[39,79,107],.63,.45],
  Cache: [[15,30,75],[40,77,109],.53,.60],
  Dust: [[15,40,85],[45,81,106],.52,.57],
  Inferno: [[20,40,85],[39,82,109],.58,.49],
  Mirage: [[15,35,75],[36,72,103],.47,.61],
  Nuke: [[15,30,65],[37,76,105],.46,.50],
  Overpass: [[20,40,80],[48,90,109],.44,.47],
};
function quantile([low,median,high], u) {
  if(u<.1) return low-5+u*50;
  if(u<.5) return low+(median-low)*(u-.1)/.4;
  if(u<.9) return median+(high-median)*(u-.5)/.4;
  return high+(u-.9)*45;
}
export function tempo(map, pace, variation) {
  const [first,plant,frequency,shareA]=landmarks[map];
  return {
    opening: Math.round(Math.max(12,quantile(first,pace)-2.5)),
    objective: Math.round(Math.min(108,quantile(plant,Math.max(0,Math.min(1,pace+variation))))),
    frequency, shareA,
  };
}

export function assignLanes(players, side, strategy, target) {
  const roles = side === "CT" ? ["AWPer","Support","Entry Fragger","IGL","Lurker"]
    : ["Entry Fragger","Support","IGL","AWPer","Lurker"];
  const order = [...players].sort((a,b) => roles.indexOf(a.role)-roles.indexOf(b.role));
  const off = target==="A"?"B":"A";
  const lanes = side === "CT" ? ["Mid","B","A","A","B"]
    : strategy.id==="fake" ? [off,target,target,"Mid",off]
    : strategy.id==="midControl" ? ["Mid",target,"Mid","Mid",off]
    : strategy.id==="split" ? [target,target,"Mid","Mid",off] : [target,target,target,"Mid",off];
  return Object.fromEntries(order.map((p,i)=>[p.id,lanes[i]]));
}
