import RAPIER from '@dimforge/rapier3d-compat';
import * as T from 'three';
import { FIELD as F, BALL_RADIUS, BALL, CAR, CURVES, KICKOFFS, RESPAWNS, PRACTICE_SPAWN, STEP, clamp, curve } from './config.js';
import { arenaSolids, containPoint } from './arena-geometry.js';
import { BoostPads } from './pads.js';

const v3=v=>new T.Vector3(v.x,v.y,v.z);
const UP=new T.Vector3(0,1,0),FORWARD=new T.Vector3(0,0,-1),RIGHT=new T.Vector3(1,0,0);
const GRAVITY=13;
const NEUTRAL={throttle:0,steer:0,roll:0,boost:false,drift:false,jump:false,jumpHeld:false};
// Collision groups are (membership << 16 | filter). Each car has two copies of its
// hull so car-ball contact can be grippy while car-wall and car-car contact slides.
const WORLD=1,BALL_GROUP=2,HULL=4,BALL_HULL=8,group=(member,filter)=>((member<<16)|filter)>>>0;
const {Min,Max}=RAPIER.CoefficientCombineRule;

export class Physics {
  async init(){
    await RAPIER.init();this.world=new RAPIER.World({x:0,y:-GRAVITY,z:0});this.world.timestep=STEP;
    this.world.numSolverIterations=8;this.world.numInternalPgsIterations=2;this.tick=0;
    this.buildArena();
    this.ball=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,BALL_RADIUS+.04,0).setLinearDamping(.03).setCcdEnabled(true));
    this.ballCollider=this.world.createCollider(RAPIER.ColliderDesc.ball(BALL_RADIUS).setMass(BALL.mass).setFriction(2).setRestitution(.6).setCollisionGroups(group(BALL_GROUP,WORLD|BALL_HULL)),this.ball);
    this.cars=[this.makeCar(0),this.makeCar(1)];this.pads=new BoostPads();this.poses=new Map([this.ball,...this.cars.map(c=>c.body)].map(body=>[body,{position:new T.Vector3(),rotation:new T.Quaternion()}]));this.reset();return this;
  }
  buildArena(){
    // World surfaces win the combine rules: ball bounce .6 / friction .35, car bounce .3.
    const add=desc=>this.world.createCollider(desc.setFriction(.35).setFrictionCombineRule(Min).setRestitution(.3).setRestitutionCombineRule(Max).setCollisionGroups(group(WORLD,BALL_GROUP|HULL)));
    const {boxes,curves}=arenaSolids();
    for(const {half,position,yaw=0}of boxes)add(RAPIER.ColliderDesc.cuboid(...half).setTranslation(...position).setRotation(new T.Quaternion().setFromAxisAngle(UP,yaw)));
    add(RAPIER.ColliderDesc.trimesh(curves.vertices,curves.indices));
  }
  makeCar(team){
    const body=this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false));
    // RocketSim Octane dimensions/offsets, at 50 source units per world unit; radius is included in the extents.
    const hull=()=>RAPIER.ColliderDesc.roundCuboid(.811994,.331591,1.15007,.055).setTranslation(0,.4151,-.277514);
    const collider=this.world.createCollider(hull().setMass(CAR.mass).setFriction(.2).setRestitution(.1).setCollisionGroups(group(HULL,WORLD|HULL)),body);
    const ballCollider=this.world.createCollider(hull().setMass(0).setFriction(2).setRestitution(0).setRestitutionCombineRule(Min).setCollisionGroups(group(BALL_HULL,BALL_GROUP)),body);
    return {body,collider,ballCollider,team,boost:CAR.spawnBoost,absent:false,flipResets:0,normal:UP.clone(),bend:new T.Vector3(),...this.freshState()};
  }
  freshState(){return {grounded:false,wheelContacts:0,worldNormal:null,jumpCount:0,airTime:0,jumpAge:10,jumpHoldTime:0,holding:false,flipTime:0,flipAge:10,flip:null,hasFlipReset:false,righting:null,handbrake:0,slideSign:1,hitCooldown:0,lastImpulseTick:-10,bumpCooldown:0,demoTime:0,boosting:false,boostTime:0,speed:0,forwardSpeed:0,steer:0,supersonic:false,supersonicTime:0};}
  // spot is given for the blue side; the orange car takes it rotated half a turn.
  placeCar(car,spot,y=.55){
    const side=car.team===0?1:-1;Object.assign(car,this.freshState());
    car.body.setEnabled(!car.absent);
    car.body.setTranslation({x:spot.x*side,y,z:spot.z*side},true);car.body.setRotation(new T.Quaternion().setFromAxisAngle(UP,spot.yaw+(side===1?0:Math.PI)),true);
    this.stop(car.body);this.savePose(car.body);
  }
  stop(body){body.setLinvel({x:0,y:0,z:0},true);body.setAngvel({x:0,y:0,z:0},true);body.resetForces(true);body.resetTorques(true);}
  resetCar(car){this.placeCar(car,PRACTICE_SPAWN);}
  reset(kickoff=null){
    const spot=kickoff===null?PRACTICE_SPAWN:KICKOFFS[kickoff];
    for(const car of this.cars){this.placeCar(car,spot);car.boost=CAR.spawnBoost;}
    this.lastTouch=null;this.pads.reset();this.placeBall({x:0,y:BALL_RADIUS+.04,z:0});
  }
  placeBall(position,velocity={x:0,y:0,z:0}){this.ball.setEnabled(true);this.stop(this.ball);this.ball.setRotation({x:0,y:0,z:0,w:1},true);this.ball.setTranslation(position,true);this.ball.setLinvel(velocity,true);this.savePose(this.ball);}
  hideBall(){this.stop(this.ball);this.ball.setEnabled(false);}
  // Rendering runs at the display's rate, not 120 Hz. Blending the last two physics
  // poses removes the judder of drawing zero, one or two steps per frame.
  savePose(body){const pose=this.poses.get(body);pose.position.copy(body.translation());pose.rotation.copy(body.rotation());}
  pose(body,alpha=1){
    const last=this.poses.get(body),position=v3(body.translation()),rotation=new T.Quaternion().copy(body.rotation());
    if(alpha<1&&last.position.distanceToSquared(position)<4){position.lerpVectors(last.position,position,alpha);rotation.slerpQuaternions(last.rotation,rotation,alpha);}
    return {position,rotation};
  }
  setAbsent(car,absent){if(car.absent===absent)return;car.absent=absent;car.body.setEnabled(!absent);}
  demolish(car){Object.assign(car,this.freshState(),{demoTime:CAR.demoTime});this.stop(car.body);car.body.setEnabled(false);}
  respawn(car){
    const other=this.cars.find(c=>c!==car),side=car.team===0?1:-1,start=this.tick%RESPAWNS.length;
    const free=RESPAWNS.map((_,i)=>RESPAWNS[(start+i)%RESPAWNS.length]).find(s=>{const p=other.body.translation();return other.demoTime>0||other.absent||Math.hypot(p.x-s.x*side,p.z-s.z*side)>4;});
    this.placeCar(car,free);car.boost=CAR.spawnBoost;
  }
  // Put a stuck car back on its wheels where it is, clear of walls and the ball.
  recover(car){
    if(car.demoTime>0||car.absent)return false;
    const p=car.body.translation(),forward=FORWARD.clone().applyQuaternion(new T.Quaternion().copy(car.body.rotation())).setY(0);
    const yaw=forward.lengthSq()>.05?Math.atan2(-forward.x,-forward.z):(car.team===0?0:Math.PI),margin=F.ramp+2;
    let x=Number.isFinite(p.x)?p.x:0,z=Number.isFinite(p.z)?p.z:F.z/2;
    if(Math.abs(z)<F.z||Math.abs(x)>F.goalWidth/2){x=clamp(x,-F.x+margin,F.x-margin);z=clamp(z,-F.z+margin,F.z-margin);}
    else{x=clamp(x,-F.goalWidth/2+2,F.goalWidth/2-2);z=clamp(z,-F.z-F.goalDepth+3,F.z+F.goalDepth-3);}
    const b=this.ball.translation();if(Math.hypot(b.x-x,b.z-z)<4&&b.y<4)z+=z>b.z?4:-4;
    const boost=car.boost;Object.assign(car,this.freshState());car.boost=boost;
    car.body.setTranslation({x,y:.55,z},true);car.body.setRotation(new T.Quaternion().setFromAxisAngle(UP,yaw),true);this.stop(car.body);this.savePose(car.body);return true;
  }

  updateCar(car,rawInput,dt,infinite=false){
    if(car.absent)return;
    if(car.demoTime>0){car.demoTime-=dt;if(car.demoTime<=0)this.respawn(car);return;}
    const input={...NEUTRAL,...rawInput};input.pitch??=input.throttle;
    const body=car.body,q=new T.Quaternion().copy(body.rotation()),pos=v3(body.translation()),velocity=v3(body.linvel());
    const axes={forward:FORWARD.clone().applyQuaternion(q),right:RIGHT.clone().applyQuaternion(q),up:UP.clone().applyQuaternion(q)};
    const frame={input,dt,pos,velocity,mass:CAR.mass,...axes};
    car.hitCooldown=Math.max(0,car.hitCooldown-dt);car.bumpCooldown=Math.max(0,car.bumpCooldown-dt);car.jumpAge+=dt;car.flipAge+=dt;
    if(infinite)car.boost=100;
    // A boost tap always lasts at least a tenth of a second, as in the original.
    car.boosting=car.boost>0&&(Boolean(input.boost)||(car.boosting&&car.boostTime<.1));car.boostTime=car.boosting?car.boostTime+dt:0;
    car.handbrake=clamp(car.handbrake+(input.drift?5:-2)*dt,0,1);
    this.probeWheels(car,frame);
    if(car.grounded)this.drive(car,frame);else this.fly(car,frame);
    if(car.righting)this.continueRighting(car,dt);
    else if(input.throttle!==0&&!car.grounded&&car.flipTime<=0&&(car.wheelContacts>0||car.worldNormal))this.autoRoll(car,frame);
    this.jump(car,frame);
    if(car.boosting){
      body.applyImpulse(axes.forward.clone().multiplyScalar(CAR.mass*(car.grounded?CAR.boostGround:CAR.boostAir)*dt),true);
      if(!infinite)car.boost=Math.max(0,car.boost-CAR.boostDrain*dt);
    }
    this.limit(body,CAR.maxSpeed,car.grounded?14:CAR.maxSpin);
    const speed=v3(body.linvel());car.speed=speed.length();car.forwardSpeed=speed.dot(axes.forward);car.steer=input.steer;
    car.supersonic=car.speed>=CAR.supersonic||(car.supersonic&&car.speed>=CAR.supersonicHold&&car.supersonicTime<CAR.supersonicGrace);
    car.supersonicTime=car.supersonic&&car.speed<CAR.supersonic?car.supersonicTime+dt:0;
  }
  // Four suspension rays: spring support, ground normal, and flip resets off the ball.
  probeWheels(car,{dt,pos,up}){
    const body=car.body,q=new T.Quaternion().copy(body.rotation()),down=up.clone().negate(),normal=new T.Vector3(),front=new T.Vector3(),rear=new T.Vector3();let contacts=0,ballContacts=0,ride=0;
    for(const x of[-.7,.7])for(const z of[-.77,.77]){
      const origin=new T.Vector3(x,.12,z).applyQuaternion(q).add(pos);
      const hit=this.world.castRayAndGetNormal(new RAPIER.Ray(origin,down),.88,true,undefined,undefined,undefined,body);
      if(!hit)continue;
      const n=v3(hit.normal);if(n.dot(up)<.35)continue;
      if(hit.collider.handle===this.ballCollider.handle){ballContacts++;continue;}
      contacts++;ride+=hit.timeOfImpact;normal.add(n);(z<0?front:rear).add(n);
      const speed=v3(body.velocityAtPoint(origin)).dot(n),spring=clamp((.76-hit.timeOfImpact)*125-speed*8,-6,65);
      if(car.jumpAge>.18&&!car.righting)body.applyImpulseAtPoint(n.multiplyScalar(spring*CAR.mass*dt/4),origin,true);
    }
    if(ballContacts>=3&&car.jumpAge>.2&&car.jumpCount>0&&!car.hasFlipReset){car.jumpCount=0;car.jumpAge=10;car.flipTime=0;car.flip=null;car.flipResets++;car.hasFlipReset=true;}
    car.wheelContacts=contacts;car.ride=contacts?ride/contacts:1;if(contacts)car.normal.copy(normal.normalize());
    // How fast the surface normal turns per unit driven; non-zero on ramps and corners.
    car.bend.set(0,0,0);if(front.lengthSq()>0&&rear.lengthSq()>0)car.bend.copy(front.normalize()).sub(rear.normalize()).divideScalar(1.54);
    car.grounded=contacts>=3&&car.jumpAge>.18&&!car.righting;
    car.airTime=car.grounded?0:car.airTime+dt;
    if(car.grounded){car.jumpCount=0;car.hasFlipReset=false;car.flipTime=0;car.flip=null;car.flipAge=10;}
  }
  drive(car,{input,dt,velocity,forward,right,up,mass}){
    const body=car.body,normal=car.normal,throttle=car.boosting?1:input.throttle;
    const tangent=forward.clone().projectOnPlane(normal).normalize(),lateral=right.clone().projectOnPlane(normal).normalize();
    let along=velocity.dot(tangent);
    // A curve bends the car's path rather than stopping it: without this the nose digs
    // into the ramp and a fast approach to a wall loses nearly all of its speed.
    const curved=car.bend.lengthSq()>.0004,into=velocity.dot(normal),lift=clamp((.62-car.ride)*30,0,8);
    if(curved&&into<lift&&lift-into<.4*Math.abs(along)){
      const speed=velocity.length();velocity.addScaledVector(normal,lift-into).setLength(speed);body.setLinvel(velocity,true);along=velocity.dot(tangent);
    }
    const side=velocity.dot(lateral),speed=Math.abs(along);
    // Without throttle, tires barely hold a wall; with it, they stick.
    const hold=throttle!==0?1:curve([[0,.1],[.71,.5],[1,1]],normal.y);
    let change;
    if(throttle!==0&&(input.drift||speed<=CAR.stopSpeed||Math.sign(along)===Math.sign(throttle)))change=throttle*CAR.throttleAcceleration*curve(CURVES.throttle,speed)*dt;
    else{const rate=throttle!==0||speed<CAR.stopSpeed?CAR.brake:CAR.coast;change=-Math.sign(along)*Math.min(speed,rate*hold*dt);}
    body.applyImpulse(tangent.multiplyScalar(change*mass),true);
    const slip=Math.abs(side)>.1?Math.abs(side)/(speed+Math.abs(side)):0,grip=20*(1-.8*slip)*(1-.9*car.handbrake)*hold;
    body.applyImpulse(lateral.multiplyScalar(-side*mass*Math.min(1,grip*dt)),true);
    const stick=.5+(throttle!==0||speed>CAR.stopSpeed?1-Math.abs(normal.y):0);
    body.applyImpulse(normal.clone().multiplyScalar(-mass*GRAVITY*stick*dt),true);
    // Powerslides turn harder and carry their direction through the slide.
    if(car.handbrake<.05)car.slideSign=along<-.5?-1:1;
    const planar=Math.hypot(along,side),turnSpeed=speed+(planar-speed)*car.handbrake,direction=car.handbrake>.05?car.slideSign:Math.sign(along);
    const turn=-input.steer*curve(CURVES.turn,turnSpeed)*turnSpeed*direction*(1+.7*car.handbrake);
    const spin=v3(body.angvel()),desired=normal.clone().multiplyScalar(turn).add(up.clone().cross(normal).multiplyScalar(curved?25:10)).addScaledVector(normal.clone().cross(car.bend),along);
    body.setAngvel(spin.lerp(desired,curved?1:1-Math.exp(-dt*(15-7*car.handbrake))),true);
  }
  fly(car,{input,dt,forward,right,up,mass}){
    const body=car.body;if(car.righting)return;
    const clampAxis=v=>clamp(v,-1,1);let {pitch,steer,roll}=input;
    if(input.drift){roll=clampAxis(roll+steer);steer=0;} // Powerslide doubles as air roll.
    const spin=v3(body.angvel());let control=car.wheelContacts===0,lockPitch=car.flipAge<CAR.flipTime+CAR.flipPitchLock;
    if(car.flipTime>0){
      // Opposite pitch cancels only the pitch part of a dodge; its roll part continues.
      const cancel=car.flip.x*pitch<-.05?Math.min(1,Math.abs(pitch)):0;
      spin.addScaledVector(right,-car.flip.x*CAR.flipPitchTorque*(1-cancel)*dt).addScaledVector(forward,car.flip.y*CAR.flipRollTorque*dt);
      control&&=cancel>0;
      car.flipTime-=dt;if(car.flipTime<=0){car.flipTime=0;car.flip=null;}
      // Dodges float: vertical speed is bled off early on, then falling is held back.
      const v=body.linvel();if(car.flipAge>=.15&&(v.y<0||car.flipAge<.21))body.setLinvel({x:v.x,y:v.y*Math.pow(.65,dt*120),z:v.z},true);
    }
    if(control){
      if(lockPitch)pitch=0;
      const {airTorque:k,airDamping:d}=CAR,wp=spin.dot(right),wy=spin.dot(up),wr=spin.dot(forward);
      spin.addScaledVector(right,(-pitch*k.pitch-wp*d.pitch*(1-Math.abs(pitch)))*dt)
        .addScaledVector(up,(-steer*k.yaw-wy*d.yaw*(1-Math.abs(steer)))*dt)
        .addScaledVector(forward,(roll*k.roll-wr*d.roll)*dt);
    }
    if(spin.length()>CAR.maxSpin)spin.setLength(CAR.maxSpin);
    body.setAngvel(spin,true);
    if(input.throttle!==0)body.applyImpulse(forward.clone().multiplyScalar(input.throttle*CAR.airThrottle*mass*dt),true);
  }
  jump(car,{input,dt,pos,velocity,forward,right,up,mass}){
    const body=car.body;
    if(car.holding){
      if(car.jumpAge<CAR.jumpMinTime||(input.jumpHeld&&car.jumpAge<CAR.jumpMaxTime)){car.jumpHoldTime=car.jumpAge;body.applyImpulse(up.clone().multiplyScalar(mass*CAR.jumpHold*(car.jumpAge<CAR.jumpMinTime?.62:1)*dt),true);}
      else car.holding=false;
    }
    if(!input.jump||car.righting)return;
    const toppled=!car.grounded&&car.worldNormal&&car.worldNormal.y>.7&&up.dot(car.worldNormal)<.6;
    if(toppled){this.startRighting(car,{up,forward,mass});return;}
    if(car.grounded||(car.jumpCount===0&&car.airTime<.1&&!car.hasFlipReset)){
      body.applyImpulse(up.clone().multiplyScalar(mass*CAR.jumpSpeed),true);
      car.jumpCount=1;car.jumpAge=0;car.jumpHoldTime=0;car.holding=true;car.grounded=false;return;
    }
    if(car.jumpCount>1||(car.jumpCount===1&&car.jumpAge-car.jumpHoldTime>=CAR.doubleWindow))return;
    car.jumpCount=2;car.holding=false;car.jumpAge=Math.max(car.jumpAge,.2);
    let x=input.pitch,y=clamp(input.steer+input.roll,-1,1);
    if(Math.abs(x)+Math.abs(y)<.5){body.applyImpulse(up.clone().multiplyScalar(mass*CAR.jumpSpeed),true);return;}
    const length=Math.hypot(x,y);x/=length;y/=length;if(Math.abs(x)<.1)x=0;if(Math.abs(y)<.1)y=0;
    // The push is horizontal whatever the car's attitude, and grows with speed for
    // sideways and backward dodges.
    const flat=forward.clone().setY(0);if(flat.lengthSq()<1e-4)flat.copy(up).setY(0).multiplyScalar(-Math.sign(forward.y)||1);flat.normalize();
    const across=new T.Vector3().crossVectors(flat,UP),along=velocity.dot(forward),ratio=Math.min(1,Math.abs(along)/CAR.maxSpeed);
    const backward=Math.abs(along)<2?x<0:(x>=0)!==(along>=0);
    const pushX=x*CAR.flipSpeed*(backward?(1+1.5*ratio)*16/15:1),pushY=y*CAR.flipSpeed*(1+.9*ratio);
    body.applyImpulse(flat.multiplyScalar(pushX*mass).addScaledVector(across,pushY*mass),true);
    car.flip={x,y};car.flipTime=CAR.flipTime;car.flipAge=0;
  }
  // Space on a car resting on its roof, side, nose or tail hops and rotates it upright.
  startRighting(car,{up,forward,mass}){
    const axis=up.clone().cross(car.worldNormal),angle=Math.acos(clamp(up.dot(car.worldNormal),-1,1));
    if(axis.lengthSq()<.03)axis.copy(forward).projectOnPlane(car.worldNormal);
    car.body.applyImpulse(car.worldNormal.clone().multiplyScalar(mass*4.5),true);
    car.righting={axis:axis.normalize(),time:.45,spin:angle/.45};car.jumpCount=1;car.jumpAge=.2;car.holding=false;car.flip=null;car.flipTime=0;
  }
  continueRighting(car,dt){
    car.righting.time-=dt;const done=car.righting.time<=0;
    car.body.setAngvel(car.righting.axis.clone().multiplyScalar(done?0:car.righting.spin),true);if(done)car.righting=null;
  }
  // Throttle rolls a partly landed or toppled car toward its wheels.
  autoRoll(car,{dt,forward,right,mass}){
    const ground=car.wheelContacts>0?car.normal:car.worldNormal,crossRight=forward.clone().cross(ground),crossForward=ground.clone().cross(crossRight);
    const rollBy=1-clamp(right.dot(crossRight),0,1),pitchBy=1-clamp(forward.dot(crossForward),0,1);
    const spin=v3(car.body.angvel()).addScaledVector(forward,(right.dot(ground)>=0?1:-1)*rollBy*80*dt).addScaledVector(right,(forward.dot(ground)>=0?-1:1)*pitchBy*80*dt);
    car.body.setAngvel(spin,true);car.body.applyImpulse(ground.clone().multiplyScalar(-2*mass*dt),true);
  }
  limit(body,maxSpeed,maxSpin){
    const v=v3(body.linvel());if(v.length()>maxSpeed)body.setLinvel(v.setLength(maxSpeed),true);
    const w=v3(body.angvel());if(w.length()>maxSpin)body.setAngvel(w.setLength(maxSpin),true);
  }

  step(inputs,dt,infinite,onEvent){
    this.tick++;for(const body of this.poses.keys())this.savePose(body);
    this.cars.forEach((car,i)=>this.updateCar(car,inputs[i],dt,i===0&&infinite));
    // Closing speeds have to be read before the solver removes them.
    const before={ball:v3(this.ball.linvel()),cars:this.cars.map(c=>v3(c.body.linvel()))};
    this.world.step();
    this.cars.forEach((car,i)=>{
      if(car.absent||car.demoTime>0)return;
      car.worldNormal=this.worldContact(car);
      if(this.ball.isEnabled()&&this.touching(car.ballCollider,this.ballCollider))this.hitBall(car,before.cars[i],before.ball,onEvent);
    });
    this.bumpCars(before.cars,onEvent);
    this.limit(this.ball,BALL.maxSpeed,BALL.maxSpin);
    this.contain(onEvent);
  }
  // Rapier also lists nearby pairs that are not touching; only solver contacts count.
  touching(a,b){let contact=null;this.world.contactPair(a,b,(m,flipped)=>{if(m.numSolverContacts()>0)contact??={m,flipped,point:m.localContactPoint1(0),other:m.localContactPoint2(0)};});return contact;}
  worldContact(car){
    const normal=new T.Vector3(),origin=car.body.translation();let found=false;
    this.world.contactPairsWith(car.collider,other=>{
      if(other.parent()?.isDynamic())return;
      this.world.contactPair(car.collider,other,m=>{if(m.numSolverContacts()===0)return;
        const n=v3(m.normal()),p=m.solverContactPoint(0);if(p&&n.dot(v3(origin).sub(v3(p)))<0)n.negate();normal.add(n);found=true;});
    });
    return found&&normal.lengthSq()>1e-6?normal.normalize():null;
  }
  // The original adds a "power hit" on top of the rigid-body collision, along the
  // flattened car-to-ball direction and proportional to the closing speed.
  hitBall(car,carVelocity,ballVelocity,onEvent){
    const offset=v3(this.ball.translation()).sub(v3(car.body.translation())),relative=ballVelocity.clone().sub(carVelocity),closing=-relative.dot(offset.clone().normalize());
    if(this.tick>car.lastImpulseTick+1&&closing>.05){
      const forward=FORWARD.clone().applyQuaternion(new T.Quaternion().copy(car.body.rotation())),speed=Math.min(relative.length(),92);
      const direction=offset.clone().multiply(new T.Vector3(1,.35,1)).normalize();direction.addScaledVector(forward,-direction.dot(forward)*.35).normalize();
      this.ball.applyImpulse(direction.multiplyScalar(speed*curve(CURVES.hit,speed)*BALL.mass),true);
    }
    car.lastImpulseTick=this.tick;this.lastTouch={team:car.team,tick:this.tick};
    if(car.hitCooldown<=0){onEvent?.('hit',{car,position:this.ball.translation(),speed:Math.max(0,closing)});}
    car.hitCooldown=.16;
  }
  bumpCars(before,onEvent){
    const [a,b]=this.cars;if([a,b].some(c=>c.absent||c.demoTime>0))return;
    const contact=this.touching(a.collider,b.collider);if(!contact)return;
    const points=contact.flipped?[contact.other,contact.point]:[contact.point,contact.other];
    for(const [i,car,victim]of[[0,a,b],[1,b,a]]){
      if(car.bumpCooldown>0||!points[i])continue;
      const velocity=before[i],toward=v3(victim.body.translation()).sub(v3(car.body.translation())).normalize(),heading=velocity.clone().normalize(),speed=velocity.dot(toward);
      if(speed<=0||speed<=before[1-i].dot(heading)||.277514-points[i].z<CAR.bumperReach)continue;
      car.bumpCooldown=CAR.bumpCooldown;
      if(car.supersonic){const position={...victim.body.translation()};this.demolish(victim);onEvent?.('demo',{position,car,victim});return;}
      const up=victim.grounded?UP.clone().applyQuaternion(new T.Quaternion().copy(victim.body.rotation())):UP.clone();
      const push=heading.multiplyScalar(curve(victim.grounded?CURVES.bumpGround:CURVES.bumpAir,speed)).addScaledVector(up,curve(CURVES.bumpUp,speed));
      victim.body.applyImpulse(push.multiplyScalar(CAR.mass),true);if(speed>4)onEvent?.('bump',{position:victim.body.translation(),car,victim,speed});
    }
  }
  // Last line of defence: nothing may leave the arena or go non-finite.
  contain(onEvent){
    for(const car of this.cars){
      if(car.absent||car.demoTime>0)continue;
      const p=car.body.translation();
      if(![p.x,p.y,p.z].every(Number.isFinite)){this.resetCar(car);continue;}
      this.keepInside(car.body,p,.05);
    }
    if(!this.ball.isEnabled())return;
    const p=this.ball.translation();
    if(![p.x,p.y,p.z].every(Number.isFinite)){this.placeBall({x:0,y:BALL_RADIUS+.04,z:0});onEvent?.('ballLost');return;}
    this.keepInside(this.ball,p,BALL_RADIUS*.6);
  }
  keepInside(body,p,inset){
    const fixed=containPoint(p,inset);if(!fixed)return;
    const v=v3(body.linvel()),inward=v3(fixed).sub(v3(p)).normalize(),into=v.dot(inward);
    if(into<0)v.addScaledVector(inward,-into);
    body.setTranslation(fixed,true);body.setLinvel(v,true);
  }
}
