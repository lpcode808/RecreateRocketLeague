import './style.css';
import * as T from 'three';
import { Physics } from './physics.js';
import { botInput, SKILLS } from './bot.js';
import { Renderer } from './render.js';
import { Controls } from './controls.js';
import { TouchUI } from './touch.js';
import { Match } from './match.js';
import { Stats } from './stats.js';
import { UI } from './ui.js';
import { AudioSystem } from './effects.js';
import { loadSettings, saveSettings } from './settings.js';
import { STEP, BLUE, ORANGE, BALL_RADIUS, CAR, FIELD, KICKOFFS, clamp } from './config.js';

const NEUTRAL={throttle:0,steer:0,pitch:0,roll:0,boost:false,drift:false,jump:false,jumpHeld:false};
const storage=(()=>{try{return window.localStorage;}catch{return null;}})();
function fail(error){
  console.error(error);let panel=document.querySelector('#loading');
  if(!panel){panel=document.createElement('div');panel.id='loading';document.body.append(panel);}
  panel.setAttribute('role','alert');panel.replaceChildren('THE MATCH STOPPED');const detail=document.createElement('span');detail.textContent='Reload to start again. '+String(error?.message??error);panel.append(detail);
}
async function boot(){
  const physics=await new Physics().init(),render=new Renderer(document.querySelector('#game')),audio=new AudioSystem(),stats=new Stats();
  const settings={...loadSettings(storage),infinite:false,paused:false};
  const match=new Match(settings.mode==='free');
  let accumulator=0,last=performance.now(),finishedShown=false,pendingJump=false,stopped=false,touch;
  const save=()=>saveSettings(storage,settings),player=physics.cars[0],bot=physics.cars[1];
  function pause(value){
    if(!value&&touch?.portrait)return;
    settings.paused=value;controls.clear();pendingJump=false;ui.paused(value,match,stats);touch?.setPaused(value);accumulator=0;
  }
  function kickoff(){
    physics.setAbsent(bot,match.freePlay);physics.reset(match.freePlay?null:Math.floor(Math.random()*KICKOFFS.length));
    stats.kickoff();bot.memory=null;render.snap(physics);
  }
  function reset(){settings.infinite=settings.mode==='free';match.reset(settings.mode==='free');stats.reset();kickoff();finishedShown=false;pause(false);}
  // Free play only: drop the ball just ahead of the car, rolling away at matching speed.
  function ballToCar(){
    if(!match.freePlay||match.phase!=='playing')return;
    const p=player.body.translation(),v=player.body.linvel(),forward=new T.Vector3(0,0,-1).applyQuaternion(new T.Quaternion().copy(player.body.rotation())).setY(0);
    if(forward.lengthSq()<.05)forward.set(0,0,-1);forward.normalize().multiplyScalar(9);
    const edge=BALL_RADIUS+FIELD.ramp;
    physics.placeBall({x:clamp(p.x+forward.x,-FIELD.x+edge,FIELD.x-edge),y:BALL_RADIUS+.04,z:clamp(p.z+forward.z,-FIELD.z+edge,FIELD.z-edge)},{x:v.x*.8,y:0,z:v.z*.8});
    stats.kickoff();ui.toast('BALL TO CAR');
  }
  function action(name,value){
    if(name==='pause'){if(match.phase!=='finished')pause(!settings.paused);else if(settings.paused)reset();}
    if(name==='blur'&&!settings.paused)pause(true);
    if(name==='help'){pause(true);ui.el['controls-details'].open=true;}
    if(name==='reset'&&match.phase!=='kickoff'){if(physics.recover(player)){render.snap(physics);ui.toast('CAR RECOVERED');}}
    if(name==='ballToCar')ballToCar();
    if(name==='camera'){settings.camera=render.cameraMode=render.cameraMode==='chase'?'ball':'chase';save();}
    if(name==='infinite'){settings.infinite=!settings.infinite;ui.toast(settings.infinite?'UNLIMITED BOOST':'STANDARD BOOST');}
    if(name==='mute'){settings.muted=audio.muted=!audio.muted;ui.muted(audio.muted);save();}
    if(name==='restart')reset();
    if(name==='mode'){settings.mode=value;save();reset();}
    if(name==='difficulty'){settings.difficulty=value;bot.memory=null;save();}
    if(name==='quality'){settings.quality=value;render.setQuality(value);save();}
  }
  const ui=new UI(action),controls=new Controls(action);controls.bindMouse(render.renderer.domElement);
  touch=new TouchUI(controls,action);
  render.cameraMode=settings.camera;audio.muted=settings.muted;ui.muted(settings.muted);
  settings.quality??=touch.enabled?'performance':'high';render.setQuality(settings.quality);
  ui.select(settings);settings.infinite=match.freePlay;kickoff();touch.setPaused(false);
  if(touch.enabled)pause(true);
  document.addEventListener('pointerdown',()=>audio.start());document.addEventListener('keydown',()=>audio.start(),{once:true});
  window.addEventListener('gamepadconnected',()=>ui.toast('CONTROLLER CONNECTED'));
  window.addEventListener('gamepaddisconnected',()=>{if(!settings.paused)pause(true);});
  // Ctrl+W cannot be blocked, and Ctrl is a powerslide key: ask before closing mid-slide.
  window.addEventListener('beforeunload',e=>{if(controls.ctrlHeld&&!settings.paused)e.preventDefault();});
  render.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();stopped=true;fail(new Error('The graphics driver reset.'));});

  function physicsEvent(type,data){
    if(type==='hit'){
      stats.touch(data.car.team);
      const force=clamp(data.speed/46,0,1);render.effects.burst(data.position,0xffe7ba,4+Math.round(force*22),4+force*8);if(data.car===player)render.shake=Math.max(render.shake,force*.22);
      audio.tone(80+data.speed*4,.12,.15+force*.35,'triangle');
    }
    if(type==='bump'){render.effects.burst(data.position,0xdfe8f0,12,6);if(data.car===player||data.victim===player)render.shake=Math.max(render.shake,.15);audio.tone(110,.14,.35,'square');}
    if(type==='demo'){stats.demo(data.car.team);render.effects.burst(data.position,0xffa344,150,20);render.shake=.5;ui.toast(data.victim===player?'DEMOLISHED · BACK IN 3':'DEMOLITION');audio.tone(70,.6,.7,'sawtooth');}
    if(type==='pickup'&&data.car===player){audio.tone(data.pad.large?700:520,.12,.15);if(data.pad.large)ui.toast('BOOST FULL');}
    if(type==='flipReset'){ui.toast('FLIP RESET');audio.tone(990,.2,.25);render.effects.burst(player.body.translation(),0xa8e5ff,30,4);}
  }
  function scoreGoal(){
    const position={...physics.ball.translation()},velocity=physics.ball.linvel(),color=match.scoringTeam===0?BLUE:ORANGE;
    const own=stats.goal(match.scoringTeam,physics.lastTouch?.team);ui.goal={own,speed:Math.hypot(velocity.x,velocity.y,velocity.z)};
    render.effects.burst(position,color,550,40);render.effects.burst(position,0xffffff,100,50);render.effects.goal(position,color);render.shake=.75;audio.goal();
    physics.hideBall();
    for(const car of physics.cars){
      if(car.absent||car.demoTime>0)continue;
      const away=new T.Vector3().copy(car.body.translation()).sub(new T.Vector3().copy(position)),distance=away.length();away.setY(Math.max(away.y,distance*.25)).normalize();
      car.body.applyImpulse(away.multiplyScalar(CAR.mass*24*clamp(1.4-distance/60,0,1)),true);
    }
  }
  function simulate(input){
    const active=match.phase==='playing',moving=active||match.phase==='goal',resets=player.flipResets;
    const opponent=()=>botInput(bot,physics.ball,{enabled:active&&!match.freePlay,skill:SKILLS[settings.difficulty]});
    physics.step(moving?[{...NEUTRAL,...input},opponent()]:[NEUTRAL,NEUTRAL],STEP,settings.infinite,physicsEvent);
    if(player.flipResets>resets)physicsEvent('flipReset');
    if(active){
      physics.pads.update(STEP,physics.cars,(car,pad)=>physicsEvent('pickup',{car,pad}));
      const call=stats.update(physics.ball);if(call&&!match.freePlay&&call.team===0)ui.toast(call.type==='save'?'SAVE':'SHOT ON GOAL');
    }
    const event=match.tick(STEP,physics.ball.translation());
    if(event==='reset')kickoff();
    if(event==='go')audio.tone(880,.2,.25);
    if(event==='goal')scoreGoal();
    if(match.phase==='finished'&&!finishedShown){finishedShown=true;setTimeout(()=>{if(match.phase==='finished')pause(true);},2200);}
  }
  function frame(now){
    if(stopped)return;requestAnimationFrame(frame);
    try{
      const dt=clamp((now-last)/1000,0,.1);last=now;
      controls.pollGamepad(navigator.getGamepads?.(),settings.paused,button=>ui.navigate(button));
      if(!settings.paused){
        // A jump press waits for the next physics tick, since frames can outpace ticks.
        accumulator+=dt;const input=controls.read();pendingJump||=input.jump;
        while(accumulator>=STEP&&!settings.paused){simulate({...input,jump:pendingJump});pendingJump=false;accumulator-=STEP;}
      }
      render.update(physics,dt,settings.paused,settings.paused?1:accumulator/STEP);audio.update(player.speed,player.boosting,settings.paused);ui.update(match,physics,render,settings,dt);
    }catch(error){stopped=true;fail(error);}
  }
  document.querySelector('#loading').remove();requestAnimationFrame(frame);
  // Development-only, deterministic scenario entry points for reproducible physics QA.
  if(import.meta.env.DEV)window.__game={physics,render,match,stats,settings,controls,reset,action,simulate,snapshot:()=>({phase:match.phase,score:[...match.score],time:match.time,car:{position:{...player.body.translation()},velocity:{...player.body.linvel()},rotation:{...player.body.rotation()},boost:player.boost,grounded:player.grounded,jumps:player.jumpCount},ball:{...physics.ball.translation()},camera:render.camera.position.toArray(),frames:render.frameCount})};
}
boot().catch(fail);
