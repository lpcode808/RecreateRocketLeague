// Expected values come from RocketSim's RLConst.h, divided by 50 source units per world unit.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { BALL_RADIUS, CURVES, STEP, curve } from '../src/config.js';
import { sandbox, vec, yaw } from './helpers.js';
const {physics,car,advance,place,up}=await sandbox();
const near=(actual,expected,tolerance,label)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${label}: ${actual} is not within ${tolerance} of ${expected}`);
const until=(condition,input,limit=8,options)=>{let t=0;while(!condition()&&t<limit){advance(STEP,input,options);t+=STEP;}return t;};

test('acceleration, braking and coasting take the reference times',()=>{
  place([0,.5,95]);advance(.4);near(until(()=>car.speed>27,{throttle:1}),1.97,.12,'0 to 27');
  place([0,.5,80],yaw(0),[0,0,-28]);near(until(()=>car.body.linvel().z>-.3,{throttle:-1}),.4,.05,'braking from 28');
  place([0,.5,80],yaw(0),[0,0,-28]);near(until(()=>car.body.linvel().z>-.3,{}),2.67,.15,'coasting from 28');
});
test('turning radius follows the reference curve at every speed',()=>{
  for(const speed of[5,10,20,28,36,45]){
    place([-30,.5,30],yaw(0),[0,0,-speed]);let turned=0,time=0;
    advance(.8,{throttle:speed>28?1:.001,steer:1},{each:t=>{car.body.setLinvel(vec(car.body.linvel()).setLength(speed),true);if(t>.4){turned+=Math.abs(car.body.angvel().y)*STEP;time+=STEP;}}});
    near(speed/(turned/time),1/curve(CURVES.turn,speed),.06/curve(CURVES.turn,speed),`radius at ${speed}`);
  }
});
test('powerslide rotates the car much faster than normal steering',()=>{
  const heading=()=>{const f=new T.Vector3(0,0,-1).applyQuaternion(new T.Quaternion().copy(car.body.rotation()));return Math.atan2(f.x,-f.z);};
  const turn=drift=>{place([-30,.5,50],yaw(0),[0,0,-26]);advance(.2);const start=heading();advance(.7,{throttle:1,steer:1,drift});return heading()-start;};
  const normal=turn(false),slide=turn(true);assert.ok(slide>normal*1.2,`${slide} vs ${normal}`);
});
test('aerial pitch, yaw and roll reach the 5.5 rad/s cap and cover a half turn on time',()=>{
  for(const [input,expected]of[[{throttle:1},.79],[{steer:1},.87],[{roll:1},.66],[{steer:1,drift:true},.66]]){
    place([0,20,0],yaw(0),[0,9,0]);advance(.1);let angle=0;const time=until(()=>{angle+=vec(car.body.angvel()).length()*STEP;return angle>=Math.PI;},input);
    near(time,expected,.06,JSON.stringify(input));near(vec(car.body.angvel()).length(),5.5,.1,'spin cap');
  }
});
test('a dodge pushes horizontally whatever the car attitude, and always lands on its wheels',()=>{
  place([0,6,0],new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),1.2));advance(.15);const before=vec(car.body.linvel());
  advance(STEP,{jump:true,throttle:1});const push=vec(car.body.linvel()).sub(before);near(push.y,0,.3,'vertical push');near(Math.hypot(push.x,push.z),10,.3,'horizontal push');
  for(const input of[{throttle:1},{throttle:-1},{steer:1},{steer:-1},{throttle:1,steer:1},{throttle:-1,steer:-1}]){
    place([0,.5,20]);advance(.5);advance(STEP,{jump:true,jumpHeld:true});advance(.12,{jumpHeld:true});advance(STEP);advance(STEP,{jump:true,...input});advance(2.2);
    assert.ok(car.grounded&&up().y>.95,`${JSON.stringify(input)} landed with up.y ${up().y}`);
  }
});
test('the ball keeps 60% of its speed off the floor and walls, not 45%',()=>{
  place([60,.5,60]);physics.placeBall({x:0,y:20,z:0});let peak=0,bounced=false;
  advance(4,{},{each:()=>{const v=physics.ball.linvel().y;if(v>1)bounced=true;if(bounced&&v>0)peak=Math.max(peak,physics.ball.translation().y);else if(bounced&&peak)bounced=false;}});
  near(Math.sqrt((peak-BALL_RADIUS)/(20-BALL_RADIUS)),.6,.04,'floor');
  physics.placeBall({x:60,y:14,z:0},{x:40,y:0,z:0});advance(.8);near(-physics.ball.linvel().x/40,.6,.04,'wall');
});
test('a fast hit drives the ball well above the speed of the car, and a near miss does nothing',()=>{
  place([0,.5,8],yaw(0),[0,0,-28]);physics.placeBall({x:0,y:BALL_RADIUS+.02,z:0});let hits=0;advance(.4,{throttle:1},{onEvent:e=>{if(e==='hit')hits++;}});
  assert.equal(hits,1);near(vec(physics.ball.linvel()).length(),40.6,3.5,'ball speed'); // 28 * (6/7 rigid + .59 power hit)
  // Rotated 45 degrees so the bounding boxes overlap while the shapes stay about .4 apart.
  place([2.6,.485,2.5],yaw(Math.PI/4));physics.placeBall({x:0,y:BALL_RADIUS+.02,z:0});hits=0;advance(.3,{},{onEvent:e=>{if(e==='hit')hits++;}});
  assert.equal(hits,0);assert.ok(vec(physics.ball.linvel()).length()<.1);
});
test('the ball can be carried on the roof',()=>{
  place([0,.5,60],yaw(0),[0,0,-12]);physics.placeBall({x:0,y:3.2,z:59.7},{x:0,y:0,z:-12});advance(1.2,{throttle:.12});
  const b=physics.ball.translation(),c=car.body.translation();assert.ok(b.y>2.6,`ball fell to ${b.y}`);assert.ok(Math.hypot(b.x-c.x,b.z-c.z)<2);
});
