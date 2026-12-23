// Each test here reproduces a way the car, ball or match used to get stuck.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { FIELD as F, BALL_RADIUS, STEP } from '../src/config.js';
import { containPoint } from '../src/arena-geometry.js';
import { sandbox, vec, yaw } from './helpers.js';
const {physics,car,advance,place,up}=await sandbox();
let seed=11;const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};

test('Space or throttle recovers a car resting on its roof, side, nose or tail',()=>{
  const poses={left:[0,Math.PI/2],right:[0,-Math.PI/2],roof:[0,Math.PI],nose:[-Math.PI/2,0],tail:[Math.PI/2,0]};
  for(const [name,[x,z]]of Object.entries(poses))for(const mode of['tap','throttle']){
    place([20,1.3,20],new T.Quaternion().setFromEuler(new T.Euler(x,0,z)));car.jumpCount=2;advance(1);
    advance(2.2,t=>mode==='throttle'?{throttle:1}:{jump:t<1.5&&t%1<STEP*.9});assert.ok(car.grounded&&up().y>.95,`${name} by ${mode}: up.y ${up().y}`);
  }
});
test('driving at a wall or corner at any speed climbs it instead of crashing',()=>{
  for(const speed of[15,28,40])for(const [name,position,angle,distance]of[['side',[60,.5,0],-Math.PI/2,14],['side at 45',[60,.5,0],-Math.PI/4,20],['corner',[55,.5,-75.5],-Math.PI/4,14],['back wall',[45,.5,-70],0,24]]){
    const direction=new T.Vector3(0,0,-1).applyQuaternion(yaw(angle)).multiplyScalar(speed);place(position,yaw(angle),direction.toArray());let worst=0,last=speed,top=0;
    advance(distance/speed+.9,{throttle:1,boost:speed>28},{infinite:true,each:t=>{if(t>.1)worst=Math.max(worst,last-car.speed);last=car.speed;top=Math.max(top,car.body.translation().y);}});
    assert.ok(worst<3,`${name} at ${speed}: lost ${worst} in one tick`);assert.ok(top>5,`${name} at ${speed}: only reached ${top}`);
  }
});
test('driving along the wall passes through a corner without hitting a ledge',()=>{
  const wall=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(0,1,0),new T.Vector3(-1,0,0),new T.Vector3(0,0,1)));
  for(const height of[8,20]){place([F.x-.5,height,-50],wall,[0,0,-35]);let slowest=99;advance(2.2,{throttle:1,boost:true},{infinite:true,each:t=>{if(t>.2)slowest=Math.min(slowest,car.speed);}});assert.ok(slowest>34,`slowed to ${slowest}`);assert.ok(car.body.translation().x<60);}
});
test('a car cannot get in behind a ramp from the goal mouth',()=>{
  for(let i=0;i<16;i++){
    const s=i%2?1:-1;place([s*8,.5,-(F.z-1-random()*3.5)],yaw(-s*Math.PI/2+(random()-.5)*.4),[s*25,0,0]);advance(1.2,{throttle:1,boost:true});
    const from=vec(car.body.translation());advance(1.5,{throttle:-1});assert.ok(vec(car.body.translation()).distanceTo(from)>3,`wedged at ${from.toArray()}`);
  }
});
test('cars and ball stay inside the arena under random play at full speed',()=>{
  for(let run=0;run<8;run++){
    physics.reset();let input={};
    advance(6,t=>{if(random()<.025)input={throttle:random()>.2?1:-1,steer:Math.round(random()*2-1),roll:Math.round(random()*2-1),boost:random()>.3,drift:random()>.8,jumpHeld:random()>.5};return {...input,jump:random()>.985};},{infinite:true,each:t=>{
      if(t%1<STEP*.9)physics.ball.setLinvel({x:(random()-.5)*230,y:(random()-.5)*120,z:(random()-.5)*230},true);
      if(!physics.ball.isEnabled())return;
      assert.equal(containPoint(car.body.translation(),0),null,'car left the arena');assert.equal(containPoint(physics.ball.translation(),BALL_RADIUS*.5),null,'ball left the arena');
    }});
  }
});
test('containment leaves legal points alone and repairs points behind walls, ramps, corners and goals',()=>{
  for(const p of[[0,.5,0],[F.x-.4,20,0],[0,3,F.z+10],[17,11,-F.z-16],[F.x-F.ramp,.05,0]])assert.equal(containPoint({x:p[0],y:p[1],z:p[2]},0),null,String(p));
  for(const p of[[F.x+3,10,0],[F.x-.2,.2,0],[F.x-1,20,F.z-1],[40,.3,-F.z+.2],[0,5,F.z+30],[0,-3,0],[0,60,0],[F.x-.3,F.height-.3,5]]){
    const fixed=containPoint({x:p[0],y:p[1],z:p[2]},.05);assert.ok(fixed,String(p));assert.equal(containPoint(fixed,.04),null,`${p} moved to ${Object.values(fixed)}`);
  }
});
test('recover rights the car near where it was, and never during a demolition',()=>{
  place([F.x-1,1,30],new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI));car.boost=57;
  assert.equal(physics.recover(car),true);advance(.5);const p=car.body.translation();assert.ok(car.grounded&&up().y>.98);assert.ok(Math.abs(p.z-30)<2&&p.x>60);assert.equal(car.boost,57);
  physics.demolish(car);assert.equal(physics.recover(car),false);advance(3.1);assert.equal(car.demoTime,0);assert.equal(car.body.isEnabled(),true);
});
test('a poisoned body is restored instead of taking the match down',()=>{
  physics.reset();physics.ball.setTranslation({x:NaN,y:0,z:0},false);physics.contain();assert.ok(Number.isFinite(physics.ball.translation().x));
});
