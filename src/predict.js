import { FIELD as F, BALL_RADIUS as R } from './config.js';
// Cheap ball flight estimate for the bot and for shot/save calls: gravity, drag, and
// bounces off flat surfaces. It ignores ramps, corners and cars, so treat it as a guide.
export function predictBall(position,velocity,seconds=3,dt=1/30){
  const p={x:position.x,y:position.y,z:position.z},v={x:velocity.x,y:velocity.y,z:velocity.z},path=[];
  for(let t=dt;t<=seconds+1e-9;t+=dt){
    const drag=1-.03*dt;v.x*=drag;v.y=v.y*drag-13*dt;v.z*=drag;p.x+=v.x*dt;p.y+=v.y*dt;p.z+=v.z*dt;
    if(p.y<R){p.y=R;v.y=v.y<-1?-v.y*.6:0;const speed=Math.hypot(v.x,v.z);if(speed>11){const k=1-Math.min(speed-11,4.5*dt)/speed;v.x*=k;v.z*=k;}}
    if(p.y>F.height-R){p.y=F.height-R;v.y=-Math.abs(v.y)*.6;}
    if(Math.abs(p.x)>F.x-R){p.x=Math.sign(p.x)*(F.x-R);v.x*=-.6;}
    if(Math.abs(p.z)>F.z-R){
      if(Math.abs(p.x)<F.goalWidth/2-R*.5&&p.y<F.goalHeight-R*.5){path.push({t,...p,goal:p.z<0?0:1});return path;}
      p.z=Math.sign(p.z)*(F.z-R);v.z*=-.6;
    }
    path.push({t,...p});
  }
  return path;
}
// Team that would score if nobody touched the ball, or null.
export const goalBound=(position,velocity,seconds=2.5)=>predictBall(position,velocity,seconds).at(-1).goal??null;
