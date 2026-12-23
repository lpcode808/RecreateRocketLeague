import * as T from 'three';
import { FIELD, clamp } from './config.js';

export const CAMERA_CLEARANCE={horizontal:1.4,vertical:1.2,ground:.7};

// Keep the camera inside the same top-down outline as the arena collision:
// straight walls, circular corner walls, and the recessed goal volume.
export function containCamera(point,field=FIELD,clearance=CAMERA_CLEARANCE){
  const p={x:point.x,y:point.y,z:point.z};
  const side=clearance.horizontal,fieldEnd=field.z-side,goalEnd=field.z+field.goalDepth-side;
  const goalHalf=Math.max(0,field.goalWidth/2-side);
  let inGoal=false;
  if(Math.abs(p.z)>fieldEnd){
    // An aerial view belongs on the field side of the goal roof. Letting it
    // enter the tunnel would clamp it down to the goal ceiling mid-flight.
    if(Math.abs(p.x)<=goalHalf&&p.y<=field.goalHeight-clearance.vertical){
      p.x=clamp(p.x,-goalHalf,goalHalf);p.z=Math.sign(p.z||1)*Math.min(Math.abs(p.z),goalEnd);inGoal=true;
    }else p.z=Math.sign(p.z||1)*fieldEnd;
  }
  // The side/end straight walls meet an inward quarter-circle, not a square.
  const cornerX=field.x-field.corner,cornerZ=field.z-field.corner;
  if(Math.abs(p.x)>cornerX&&Math.abs(p.z)>cornerZ){
    const sx=Math.sign(p.x||1),sz=Math.sign(p.z||1),dx=p.x-sx*cornerX,dz=p.z-sz*cornerZ;
    const radius=Math.max(0,field.corner-side),distance=Math.hypot(dx,dz);
    if(distance>radius){p.x=sx*cornerX+dx/distance*radius;p.z=sz*cornerZ+dz/distance*radius;}
  }
  p.x=clamp(p.x,-field.x+side,field.x-side);
  p.y=clamp(p.y,clearance.ground,(inGoal?field.goalHeight:field.height)-clearance.vertical);
  return p;
}

const UP=new T.Vector3(0,1,0),FORWARD=new T.Vector3(0,0,-1);
const DISTANCE=5.4,HEIGHT=2.2,CAR_ANGLE=.09,degrees=Math.PI/180;
const flat=v=>v.clone().setY(0);
// Orientation whose -Z is `forward` and whose Y is as close to `up` as possible.
function facing(forward,up){
  const back=forward.clone().negate(),right=new T.Vector3().crossVectors(up,back);
  if(right.lengthSq()<1e-6)right.crossVectors(Math.abs(back.y)>.9?new T.Vector3(0,0,1):UP,back);
  right.normalize();return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right,new T.Vector3().crossVectors(back,right),back));
}
// Follows the car the way the original does: it travels with the driving surface on
// walls and ceilings, with the direction of travel (not the spinning nose) in the air,
// and in ball cam keeps both the ball and the car in frame.
export class CameraRig{
  constructor(){this.frame=new T.Quaternion();this.position=new T.Vector3();this.target=new T.Vector3();this.up=UP.clone();}
  snap(view){this.update(0,view,true);}
  update(dt,{position,rotation,velocity,grounded,normal,speed,ball,mode},instant=false){
    const current=FORWARD.clone().applyQuaternion(this.frame),nose=FORWARD.clone().applyQuaternion(rotation),toBall=ball?ball.clone().sub(position):null;
    const surface=grounded?normal:UP;let forward,rate=8;
    if(mode==='ball'&&toBall&&flat(toBall).length()>2.5){
      // Cap the tilt so a ball overhead lifts the view without dropping the car.
      const level=flat(toBall),pitch=clamp(Math.atan2(toBall.y,level.length()),-20*degrees,38*degrees);
      forward=level.normalize().multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));rate=13;
    }else if(grounded||instant)forward=nose;
    else{
      const travel=velocity.clone().multiply(new T.Vector3(1,.5,1));
      forward=travel.length()>8&&flat(travel).normalize().dot(flat(current).normalize())>0?travel.normalize():flat(current).lengthSq()>.05?flat(current).normalize():flat(nose).lengthSq()>.05?flat(nose).normalize():current;rate=5;
    }
    // Lean the rig off the surface being driven on, but keep the horizon level.
    const lift=UP.clone().addScaledVector(surface,mode==='ball'?.4:1.3);
    const wanted=facing(forward,lift.addScaledVector(forward,-lift.dot(forward)).lengthSq()>.01?lift:surface);
    if(instant)this.frame.copy(wanted);else this.frame.slerp(wanted,1-Math.exp(-dt*rate));
    const ahead=FORWARD.clone().applyQuaternion(this.frame),above=UP.clone().applyQuaternion(this.frame);
    const wantedPosition=position.clone().addScaledVector(ahead,-(DISTANCE+speed*.018)).addScaledVector(above,HEIGHT);
    this.position.copy(containCamera(wantedPosition));
    // Backed against a wall there is no room behind the car: rise instead of closing in.
    const squeeze=4-this.position.distanceTo(position);if(squeeze>0)this.position.copy(containCamera(this.position.addScaledVector(grounded&&normal.y<.5?normal:UP,squeeze)));
    const toCar=position.clone().sub(this.position).normalize();let view=ahead.clone().addScaledVector(above,-CAR_ANGLE).normalize();
    if(mode==='ball'&&toBall){
      const sight=ball.clone().sub(this.position).normalize(),spread=sight.angleTo(toCar),limit=27*degrees;
      const blend=flat(toBall).length()>2.5?1:.0;
      const shared=spread>limit?sight.clone().lerp(toCar,clamp((spread-limit)/spread,0,.5)).normalize():sight;
      view=view.lerp(shared,blend).normalize();
    }else if(squeeze>0)view.lerp(toCar,clamp(squeeze/4,0,.6)).normalize();
    this.view??=view.clone();if(instant)this.view.copy(view);else this.view.lerp(view,1-Math.exp(-dt*16)).normalize();
    this.target.copy(this.position).add(this.view);
    const roll=UP.clone().addScaledVector(surface,.15);roll.addScaledVector(this.view,-roll.dot(this.view));
    if(roll.lengthSq()<.02)roll.copy(above).addScaledVector(this.view,-above.dot(this.view));roll.normalize();
    if(instant)this.up.copy(roll);else this.up.lerp(roll,1-Math.exp(-dt*8)).normalize();
    return this;
  }
}
