export const FIELD = { x: 81.92, z: 102.4, height: 40.88, goalWidth: 35.72, goalHeight: 12.84, goalDepth: 17.6, ramp: 5.12, corner: 11.5 };
export const BALL_RADIUS = 1.825;
export const STEP = 1 / 120;
export const BLUE = 0x168aff, ORANGE = 0xff9c27;
export const clamp = (v,a,b) => Math.max(a,Math.min(b,v));

// Handling constants follow RocketSim's published RLConst.h, divided by 50 (source
// units per world unit). Angular values are already radians. Times are seconds.
export const CAR = {
  mass: 180, maxSpeed: 46, maxSpin: 5.5, driveSpeed: 28.2,
  throttleAcceleration: 32, airThrottle: 4/3, brake: 70, coast: 10.5, stopSpeed: .5,
  boostGround: 19.83, boostAir: 21.17, boostDrain: 100/3, spawnBoost: 100/3,
  jumpSpeed: 5.833, jumpHold: 29.17, jumpMinTime: .025, jumpMaxTime: .2, doubleWindow: 1.25,
  // Pitch, yaw, roll angular acceleration and damping while airborne.
  airTorque: { pitch: 12.46, yaw: 9.11, roll: 38.35 }, airDamping: { pitch: 2.88, yaw: 1.92, roll: 4.79 },
  flipTime: .65, flipPitchLock: .3, flipSpeed: 10, flipPitchTorque: 224, flipRollTorque: 260,
  supersonic: 44, supersonicHold: 42, supersonicGrace: 1,
  demoTime: 3, bumpCooldown: .25, bumperReach: 1.29,
};
export const BALL = { mass: 30, maxSpeed: 120, maxSpin: 6 };
export const PAD = { large: { radius: 4.16, amount: 100, cooldown: 10 }, small: { radius: 2.88, amount: 12, cooldown: 4 }, height: 3.3 };

// Piecewise-linear lookup over [input, output] pairs.
export function curve(points,x){
  if(x<=points[0][0])return points[0][1];
  for(let i=1;i<points.length;i++){const [x0,y0]=points[i-1],[x1,y1]=points[i];if(x<=x1)return y0+(y1-y0)*(x-x0)/(x1-x0);}
  return points.at(-1)[1];
}
export const CURVES = {
  throttle: [[0,1],[28,.1],[28.2,0]],
  // Turning curvature (1/radius) by forward speed.
  turn: [[0,.345],[10,.199],[20,.1175],[30,.06875],[35,.055],[46,.044]],
  // Extra ball speed as a fraction of the closing speed.
  hit: [[0,.65],[10,.65],[46,.55],[92,.3]],
  bumpGround: [[0,.017],[28,22],[44,30.6]], bumpAir: [[0,.017],[28,27.8],[44,38.9]], bumpUp: [[0,.007],[28,5.56],[44,8.34]],
};

// Blue-side kickoff and respawn spots; orange uses the same spot rotated half a turn.
export const KICKOFFS = [
  {x:-40.96,z:51.2,yaw:-Math.PI/4},{x:40.96,z:51.2,yaw:Math.PI/4},
  {x:-5.12,z:76.8,yaw:0},{x:5.12,z:76.8,yaw:0},{x:0,z:92.16,yaw:0},
];
export const RESPAWNS = [{x:-46.08,z:92.16,yaw:0},{x:46.08,z:92.16,yaw:0},{x:-53.76,z:92.16,yaw:0},{x:53.76,z:92.16,yaw:0}];
export const PRACTICE_SPAWN = {x:0,z:65,yaw:0};

export const PAD_POSITIONS = [
  ...[-1,1].flatMap(x=>[-1,1].map(z=>({x:x*61.44,z:z*81.92,large:true}))),
  ...[-1,1].map(x=>({x:x*71.68,z:0,large:true})),
  ...[-1,1].flatMap(s=>[[0,84.8],[-35.84,83.68],[35.84,83.68],[-18.8,66.16],[18.8,66.16],[0,56.32],[-71.68,49.68],[71.68,49.68],[-35.76,46],[35.76,46],[-40.96,20.72],[0,20.48],[40.96,20.72]].map(([x,z])=>({x,z:z*s,large:false}))),
  {x:-20.48,z:0,large:false},{x:20.48,z:0,large:false}
];
