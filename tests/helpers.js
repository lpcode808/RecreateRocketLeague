import * as T from 'three';
import { Physics } from '../src/physics.js';
import { BALL_RADIUS, STEP } from '../src/config.js';
export const vec=v=>new T.Vector3(v.x,v.y,v.z);
export const yaw=a=>new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),a);
const neutral={throttle:0,steer:0,roll:0,jump:false,jumpHeld:false,boost:false};
// One blue car on an empty pitch: the opponent is absent and the ball parked far away.
export async function sandbox(){
  const physics=await new Physics().init(),car=physics.cars[0];physics.setAbsent(physics.cars[1],true);
  return {physics,car,
    advance(seconds,input={},{infinite=false,onEvent,each}={}){for(let i=0;i<Math.round(seconds/STEP);i++){physics.step([{...neutral,...(typeof input==='function'?input(i*STEP):input)},neutral],STEP,infinite,onEvent);each?.(i*STEP);}},
    place(position,rotation=yaw(0),velocity=[0,0,0]){physics.reset();physics.placeBall({x:0,y:BALL_RADIUS,z:-95});const [x,y,z]=position;car.body.setTranslation({x,y,z},true);car.body.setRotation(rotation,true);car.body.setLinvel({x:velocity[0],y:velocity[1],z:velocity[2]},true);},
    up:()=>new T.Vector3(0,1,0).applyQuaternion(new T.Quaternion().copy(car.body.rotation())),
  };
}
