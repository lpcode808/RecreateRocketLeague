import test from 'node:test';
import assert from 'node:assert/strict';
import { Physics } from '../src/physics.js';
import { botInput, SKILLS } from '../src/bot.js';
import { BoostPads } from '../src/pads.js';
import { Stats } from '../src/stats.js';
import { Match, goalForBall } from '../src/match.js';
import { goalBound } from '../src/predict.js';
import { FIELD as F, BALL_RADIUS, KICKOFFS, STEP } from '../src/config.js';
const physics=await new Physics().init(),[blue,orange]=physics.cars,neutral={};

test('every kickoff spot is mirrored, equally far from the ball, and faces the field',()=>{
  for(let i=0;i<KICKOFFS.length;i++){
    physics.reset(i);const a=blue.body.translation(),b=orange.body.translation();
    assert.ok(Math.abs(a.x+b.x)<1e-3&&Math.abs(a.z+b.z)<1e-3);assert.ok(a.z>0);assert.equal(Math.round(blue.boost),33);
    for(let k=0;k<60;k++)physics.step([{throttle:1},{throttle:1}],STEP);assert.ok(blue.body.translation().z<a.z);assert.ok(orange.body.translation().z>b.z);
  }
});
test('pads refill from their full radius, respect cooldowns, and skip full or demolished cars',()=>{
  const pads=new BoostPads(),big=pads.items.find(p=>p.large),small=pads.items.find(p=>!p.large);
  const car=(x,z,boost,extra={})=>({boost,demoTime:0,body:{translation:()=>({x,y:.5,z})},...extra});
  const a=car(big.x+3.9,big.z,10);pads.update(STEP,[a]);assert.equal(a.boost,100);assert.equal(big.cooldown,10);
  const b=car(big.x,big.z,10);pads.update(9.9,[b]);assert.equal(b.boost,10);pads.update(.2,[b]);assert.equal(b.boost,100);
  const c=car(small.x,small.z+2.7,20);pads.update(STEP,[c]);assert.equal(c.boost,32);
  pads.reset();const full=car(big.x,big.z,100),wreck=car(big.x,big.z,5,{demoTime:1});pads.update(STEP,[full,wreck]);assert.equal(big.cooldown,0);assert.equal(wreck.boost,5);
});
test('only a supersonic front-end hit demolishes; slower hits bump the other car away',()=>{
  const crash=(speed,facing=0)=>{
    physics.reset();physics.placeBall({x:0,y:BALL_RADIUS,z:-95});const events=[];
    blue.body.setTranslation({x:0,y:.5,z:10},true);blue.body.setLinvel({x:0,y:0,z:-speed},true);if(facing)blue.body.setRotation({x:0,y:1,z:0,w:0},true);
    orange.body.setTranslation({x:0,y:.5,z:0},true);orange.body.setLinvel({x:0,y:0,z:0},true);
    for(let i=0;i<70;i++)physics.step([{boost:speed>40,throttle:facing?-1:1},neutral],STEP,true,(type,data)=>events.push([type,data.car?.team]));return events.filter(e=>e[0]==='demo'||e[0]==='bump');
  };
  assert.deepEqual(crash(45.5)[0],['demo',0]);assert.ok(orange.demoTime>0);assert.equal(orange.body.isEnabled(),false);
  const bumps=crash(25);assert.deepEqual(bumps[0],['bump',0]);assert.equal(orange.demoTime,0);assert.ok(orange.body.linvel().z<-10);
  assert.deepEqual(crash(25,1).filter(e=>e[0]==='demo'),[]);
});
test('free play never runs the clock and returns straight to play after a goal',()=>{
  const m=new Match(true);assert.equal(m.phase,'playing');for(let i=0;i<1000;i++)m.tick(1,{x:0,y:2,z:0});assert.equal(m.time,300);
  assert.equal(m.tick(STEP,{x:0,y:2,z:-110}),'goal');assert.equal(m.tick(2,{x:0,y:2,z:0}),'reset');assert.equal(m.phase,'playing');assert.equal(m.overtime,false);
});
test('shots, saves and own goals are credited to the right team',()=>{
  const ball=(z,vz)=>({translation:()=>({x:0,y:2,z}),linvel:()=>({x:0,y:0,z:vz})}),settle=(s,b)=>{let call=null;for(let i=0;i<10;i++)call??=s.update(b);return call;};
  assert.equal(goalBound({x:0,y:2,z:-60},{x:0,y:0,z:-40}),0);assert.equal(goalBound({x:60,y:2,z:-60},{x:0,y:0,z:-40}),null);
  const s=new Stats();s.touch(0);assert.deepEqual(settle(s,ball(-60,-40)),{type:'shot',team:0});
  s.touch(1);assert.deepEqual(settle(s,ball(-60,30)),{type:'save',team:1});
  s.touch(0);settle(s,ball(-60,-40));assert.equal(s.goal(0,0),false);assert.equal(s.goal(1,0),true);
  assert.deepEqual(s.teams.map(t=>[t.goals,t.shots,t.saves]),[[1,2,0],[1,0,1]]);
});
// Two bots play each other. A stuck car, an ignored ball or a kickoff stalemate shows up as
// a long gap between touches.
for(const skill of Object.keys(SKILLS))test(`${skill} bots keep the ball in play`,()=>{
  let kickoff=0,quiet=0,longest=0,touches=0,goals=0;physics.reset(0);
  for(let i=0;i<120*60;i++){
    quiet+=STEP;physics.step([botInput(blue,physics.ball,{skill:SKILLS[skill]}),botInput(orange,physics.ball,{skill:SKILLS[skill]})],STEP,false,type=>{if(type==='hit'){touches++;quiet=0;}});
    physics.pads.update(STEP,physics.cars);longest=Math.max(longest,quiet);
    if(goalForBall(physics.ball.translation())!==null){goals++;physics.reset(++kickoff%KICKOFFS.length);quiet=0;}
  }
  assert.ok(longest<15,`${longest.toFixed(1)}s without a touch`);assert.ok(touches>15,`${touches} touches`);
});
test('each bot level scores on an idle opponent',()=>{
  for(const skill of Object.values(SKILLS)){
    let time=0,scored=false;physics.reset(4);while(!scored&&time<75){physics.step([neutral,botInput(orange,physics.ball,{skill})],STEP);time+=STEP;scored=goalForBall(physics.ball.translation())===1;}
    assert.ok(scored,`${skill.name} did not score in ${time.toFixed(0)}s`);
  }
});
test('drawn poses blend between ticks but never smear across a teleport',()=>{
  physics.reset();blue.body.setLinvel({x:0,y:0,z:-30},true);physics.step([neutral,neutral],STEP);
  const at=a=>physics.pose(blue.body,a).position.z,step=at(0)-at(1);assert.ok(Math.abs(step-.25)<.02);assert.ok(Math.abs(at(.5)-(at(0)+at(1))/2)<1e-6);
  physics.reset(0);assert.ok(Math.abs(at(0)-51.2)<1e-3);
});
