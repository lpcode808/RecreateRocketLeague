import * as T from 'three';
import { FIELD as F, BALL_RADIUS as R, CURVES, clamp, curve } from './config.js';
import { predictBall } from './predict.js';
const v3=v=>new T.Vector3(v.x,v.y,v.z);
const IDLE={throttle:0,steer:0,pitch:0,roll:0,boost:false,drift:false,jump:false,jumpHeld:false};
// aim: worst-case aiming error in world units. react: earliest ball position it plans for.
// Long bot-vs-bot runs showed that dodging into the ball and detouring for boost pads both
// made this bot weaker, so it does neither. It still collects pads it drives over.
export const SKILLS={
  rookie:{name:'ROOKIE',topSpeed:19,boost:false,jump:false,aim:3.4,react:.4},
  pro:{name:'PRO',topSpeed:30,boost:true,jump:true,aim:2.2,react:.2},
  allstar:{name:'ALL-STAR',topSpeed:46,boost:true,jump:true,aim:.3,react:0},
};
const freshMemory=()=>({time:0,circling:0,stuck:0,reverse:0,turn:1,jumpRest:0});

// Steering and speed control toward a point: slow down whenever the turn needs it.
function driveTo(car,target,speedLimit,frame){
  const local=target.clone().sub(frame.pos).applyQuaternion(frame.inverse),angle=Math.atan2(local.x,-local.z),distance=Math.hypot(local.x,local.z);
  const bend=2*Math.abs(local.x)/Math.max(4,distance*distance);let allowed=46;while(allowed>8&&curve(CURVES.turn,allowed)<bend)allowed-=2;
  const goal=Math.min(speedLimit,Math.abs(angle)>1.6?14:allowed),behind=Math.abs(angle)>2.3&&distance<14&&car.forwardSpeed<8;
  if(behind)return {throttle:-1,steer:clamp((Math.PI-Math.abs(angle))*Math.sign(angle)*3,-1,1)*-1,angle,distance,goal,drift:false};
  const yawRate=frame.spin.dot(frame.up);
  return {throttle:car.forwardSpeed>goal+3?-1:car.forwardSpeed>goal?0:1,steer:clamp((angle+yawRate*.06)*3.2,-1,1),angle,distance,goal,drift:Math.abs(angle)>1.5&&car.forwardSpeed>11};
}
// In the air: level out so the landing is on wheels.
function land({forward,right,up}){
  return {...IDLE,throttle:1,pitch:clamp(forward.y*2.5,-1,1),roll:clamp((up.y<0?Math.sign(right.y)||1:right.y)*2,-1,1)};
}
export function botInput(car,ball,{enabled=true,skill=SKILLS.pro,dt=1/120}={}){
  if(!enabled||car.absent||car.demoTime>0){car.memory=freshMemory();return {...IDLE};}
  const memory=car.memory??=freshMemory();memory.time+=dt;
  for(const timer of['reverse','jumpRest'])memory[timer]=Math.max(0,memory[timer]-dt);
  const q=new T.Quaternion().copy(car.body.rotation()),pos=v3(car.body.translation()),axis=(x,y,z)=>new T.Vector3(x,y,z).applyQuaternion(q);
  const frame={pos,inverse:q.clone().invert(),forward:axis(0,0,-1),right:axis(1,0,0),up:axis(0,1,0),spin:v3(car.body.angvel())};
  const ballAt=v3(ball.translation()),ballSpeed=v3(ball.linvel()),attack=car.team===0?-1:1; // sign of z we shoot toward

  if(!car.grounded){
    const toppled=car.worldNormal&&frame.up.y<.5&&car.airTime>.8&&memory.jumpRest<=0&&!car.righting;
    if(toppled){memory.jumpRest=.7;return {...IDLE,throttle:1,jump:true};}
    return car.flipTime>0?{...IDLE,throttle:1}:land(frame);
  }

  // Meet the ball at the first moment we could plausibly get there.
  const path=predictBall(ballAt,ballSpeed,3),pace=Math.max(car.speed,Math.min(skill.topSpeed,24));
  const reachable=path.find(p=>p.t>=skill.react&&p.y<(skill.jump?5.5:3.2)&&Math.hypot(p.x-pos.x,p.z-pos.z)<=pace*p.t+3)??path.at(-1);
  const meet=new T.Vector3(reachable.x,0,reachable.z),danger=path.at(-1).goal===(attack<0?1:0);
  const goal=new T.Vector3(clamp(meet.x*.25,-6,6),0,attack*(F.z+4)),aim=goal.sub(meet).normalize();
  if(Math.abs(meet.x)>F.x-9)aim.set(0,0,attack); // clear along the wall, not into it
  // Lead the shot: the ball keeps part of its own motion after the hit.
  aim.multiplyScalar(30).addScaledVector(ballSpeed.clone().setY(0),-.4).normalize();
  const gap=Math.hypot(meet.x-pos.x,meet.z-pos.z),ahead=pos.clone().setY(0).sub(meet).dot(aim); // >0: we are goal-side of the ball
  // Lining up a perfect shot can turn into orbiting a slow ball. After a couple of
  // seconds nearby without a touch, just go and hit it.
  memory.circling=gap<18&&meet.distanceTo(ballAt.clone().setY(0))<12?memory.circling+dt:0;if(car.hitCooldown>0)memory.circling=0;
  const commit=memory.circling>2;
  let target,limit=skill.topSpeed;
  const kickoff=Math.hypot(ballAt.x,ballAt.z)<.5&&ballSpeed.length()<.5;
  if(kickoff)target=new T.Vector3(attack*.35,0,0);
  else if(commit)target=meet.clone();
  else if(ahead>2&&!danger){
    // Wrong side: loop back around the ball instead of knocking it toward our own goal.
    const side=Math.sign(pos.x-meet.x)||1,room=clamp(ahead+4,6,9);
    target=meet.clone().addScaledVector(aim,-10);target.x+=side*room;if(Math.abs(target.x)>F.x-6)target.x=meet.x-side*room;
  }else if(danger&&ahead>2)target=meet.clone().addScaledVector(aim,-3);
  else{
    // Contact has to come from the side facing away from the goal. If we are nearly
    // lined up, aim for that side of the ball; otherwise swing round behind it first.
    const lined=meet.clone().sub(pos).setY(0).normalize().dot(aim)>.8;
    target=meet.clone().addScaledVector(aim,-(lined?Math.min(1.7,gap*.4):clamp(gap*.5,4,16)));
  }
  const wobble=skill.aim*Math.min(1,gap/20);target.x+=Math.sin(memory.time*.9+car.team*2)*wobble;target.z+=Math.cos(memory.time*.7)*wobble*.5;

  // Stay out of our own net and off the ramps unless the ball is there.
  const deep=Math.abs(meet.z)>F.z-6||Math.abs(pos.z)>F.z-3;
  if(Math.abs(pos.z)>F.z-1){target.x=clamp(pos.x,-F.goalWidth/2+4,F.goalWidth/2-4)*.6;target.z=Math.sign(pos.z)*(F.z-12);limit=Math.min(limit,26);}
  target.x=clamp(target.x,-F.x+(deep?2:4),F.x-(deep?2:4));target.z=clamp(target.z,-F.z+(deep?1.5:4),F.z-(deep?1.5:4));

  const drive=driveTo(car,target,limit,frame);
  // Pushing without moving means a wall, a post or a car: back off, turning.
  memory.stuck=car.speed<2.5&&memory.time>1?memory.stuck+dt:0;
  if(memory.stuck>.7){memory.stuck=0;memory.reverse=.7;memory.turn=-memory.turn;}
  if(memory.reverse>0)return {...IDLE,throttle:drive.throttle>0?-1:1,steer:memory.turn};

  const straight=Math.abs(drive.angle)<.14,input={...IDLE,throttle:drive.throttle,steer:drive.steer,drift:drive.drift};
  input.boost=skill.boost&&straight&&drive.goal>car.speed+2&&(kickoff||danger||drive.distance>22)&&car.speed<skill.topSpeed-1;
  const toBall=ballAt.clone().sub(pos),near=Math.hypot(toBall.x,toBall.z),facing=toBall.clone().setY(0).normalize().dot(frame.forward);
  const closing=v3(car.body.linvel()).sub(ballSpeed).dot(toBall.clone().normalize());
  if(skill.jump&&memory.jumpRest<=0&&ballAt.y>3.3&&ballAt.y<6.5&&near<2.5+closing*.3&&facing>.8){memory.jumpRest=1.2;input.jump=true;input.jumpHeld=true;}
  return input;
}
