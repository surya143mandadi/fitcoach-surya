// Observable movement only; thresholds identify cycles, not a "correct" squat.
export function kneeAngle(poses, aspect){
  if(poses.length!==1||!Number.isFinite(aspect)||aspect<=0)return null;
  const p=poses[0];
  const trackedPt=x=>x&&Number.isFinite(x.x)&&Number.isFinite(x.y)&&x.visibility>=.60&&x.x>.02&&x.x<.98&&x.y>.02&&x.y<.98;
  const sides=[[11,23,25,27],[12,24,26,28]].map(ix=>ix.map(i=>p[i])).filter(x=>x.every(trackedPt)).sort((a,b)=>b.reduce((s,x)=>s+x.visibility,0)-a.reduce((s,x)=>s+x.visibility,0));
  if(!sides.length)return null;
  const [s,h,k,a]=sides[0];
  const d=(l,r)=>Math.hypot((l.x-r.x)*aspect,l.y-r.y);
  if(d(s,a)<.22||d(h,k)<.05||d(k,a)<.05)return null;
  if(trackedPt(p[11])&&trackedPt(p[12])&&d(p[11],p[12])>.63*d(s,h))return null;
  const x=(h.x-k.x)*aspect,y=h.y-k.y,z=(a.x-k.x)*aspect,w=a.y-k.y;
  const cos=(x*z+y*w)/(Math.hypot(x,y)*Math.hypot(z,w));
  return Number.isFinite(cos)?Math.acos(Math.min(1,Math.max(-1,cos)))*180/Math.PI:null;
}
export function counter(){
  let n=0, idle=0, last=-Infinity, phase='setup', start=0, descent=0;
  return (angle,now)=>{
    if(angle===null||now-last>450){phase='setup';idle=0;}
    if(angle===null)return {n,phase:'lost'};
    last=now;
    if(phase==='setup'){idle=angle>=155?idle+1:0;if(idle>=3)phase='ready';return {n,phase};}
    if(phase==='ready'&&angle<148){phase='moving';start=now;}
    if(phase==='moving'&&angle<=118){phase='bottom';descent=now-start;}
    if(phase==='moving'&&angle>=155)phase='ready';
    if(phase==='bottom'&&angle>=155){phase='ready';return {n:++n,phase,rep:true,fast:descent<480};}
    return {n,phase};
  };
}
