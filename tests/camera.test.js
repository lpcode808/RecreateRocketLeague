import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELD } from '../src/config.js';
import * as T from 'three';
import { CAMERA_CLEARANCE, CameraRig, containCamera } from '../src/camera.js';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);

test('camera containment follows the rounded corner wall instead of the rectangular field bounds',()=>{
 const p=containCamera({x:FIELD.x+20,y:8,z:FIELD.z+20});
 const cx=FIELD.x-FIELD.corner,cz=FIELD.z-FIELD.corner;
 close(Math.hypot(p.x-cx,p.z-cz),FIELD.corner-CAMERA_CLEARANCE.horizontal);
 assert.ok(p.x<FIELD.x-CAMERA_CLEARANCE.horizontal);
 assert.ok(p.z<FIELD.z-CAMERA_CLEARANCE.horizontal);
});

test('camera enters the goal only below its roof and keeps aerial views on the field side',()=>{
 const inside=containCamera({x:0,y:27,z:-105});
 close(inside.z,-FIELD.z+CAMERA_CLEARANCE.horizontal);
 close(inside.y,27);
 const tunnel=containCamera({x:0,y:6,z:FIELD.z+FIELD.goalDepth+5});
 close(tunnel.z,FIELD.z+FIELD.goalDepth-CAMERA_CLEARANCE.horizontal);
 const outside=containCamera({x:FIELD.goalWidth/2,y:6,z:FIELD.z+4});
 close(outside.z,FIELD.z-CAMERA_CLEARANCE.horizontal);
});

test('already safe camera positions remain unchanged',()=>{
 const point={x:12,y:7,z:-44};
 assert.deepEqual(containCamera(point),point);
});

test('containment repairs an out-of-bounds smoothed frame as well as a target',()=>{
 const stale={x:FIELD.x+20,y:8,z:FIELD.z+20},target={x:0,y:8,z:0};
 const smoothed={x:stale.x*.9+target.x*.1,y:8,z:stale.z*.9+target.z*.1};
 const p=containCamera(smoothed),cx=FIELD.x-FIELD.corner,cz=FIELD.z-FIELD.corner;
 assert.ok(Math.hypot(p.x-cx,p.z-cz)<=FIELD.corner-CAMERA_CLEARANCE.horizontal+1e-9);
});

const yaw=a=>new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),a),v=(x,y,z)=>new T.Vector3(x,y,z);
const view=(extra={})=>({position:v(0,.5,0),rotation:yaw(0),velocity:v(0,0,0),grounded:true,normal:v(0,1,0),speed:0,ball:v(0,1.8,-60),mode:'chase',...extra});
const settle=(rig,state,seconds=1.5)=>{for(let i=0;i<seconds*60;i++)rig.update(1/60,state);return rig;};
// Where a world point lands on screen, in the -1..1 range, for a 16:9 window.
function onScreen(rig,point){const camera=new T.PerspectiveCamera(72,16/9,.1,500);camera.position.copy(rig.position);camera.up.copy(rig.up);camera.lookAt(rig.target);camera.updateMatrixWorld();const p=point.clone().project(camera);return p.z<1&&Math.abs(p.x)<.95&&Math.abs(p.y)<.95;}

test('camera turns through an exact half turn instead of stalling',()=>{
 const rig=new CameraRig();rig.snap(view());settle(rig,view({rotation:yaw(Math.PI)}));
 assert.ok(rig.position.z<-4,`camera should be behind the turned car, got ${rig.position.z}`);
});
test('ball cam keeps both ball and car on screen, including a ball high overhead',()=>{
 for(const ball of[v(0,1.8,-60),v(12,26,-13),v(-3,18,-4),v(30,38,10),v(0,1.8,6)]){
  const state=view({mode:'ball',ball}),rig=new CameraRig();rig.snap(state);settle(rig,state);
  assert.ok(onScreen(rig,ball),`ball at ${ball.toArray()} is off screen`);assert.ok(onScreen(rig,state.position),`car is off screen with ball at ${ball.toArray()}`);
 }
});
test('car cam frames the car on the floor, side wall and ceiling without entering it',()=>{
 const basis=(right,up,back)=>new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(v(...right),v(...up),v(...back)));
 const cases={floor:{},along:{position:v(81.4,14,0),rotation:basis([0,1,0],[-1,0,0],[0,0,1]),normal:v(-1,0,0)},climbing:{position:v(81.4,20,0),rotation:basis([0,0,1],[-1,0,0],[0,-1,0]),normal:v(-1,0,0)},ceiling:{position:v(20,40.4,0),rotation:basis([0,0,1],[0,-1,0],[1,0,0]),normal:v(0,-1,0)}};
 for(const [name,extra]of Object.entries(cases)){const state=view(extra),rig=new CameraRig();rig.snap(view());settle(rig,state,3);assert.ok(onScreen(rig,state.position),`${name}: car off screen`);assert.ok(rig.position.distanceTo(state.position)>3,`${name}: camera too close`);}
});
test('a front flip does not swing the camera round',()=>{
 const rig=new CameraRig();rig.snap(view());const flying={velocity:v(0,2,-30),speed:30,grounded:false};
 for(let i=0;i<60;i++){rig.update(1/60,view({...flying,rotation:new T.Quaternion().setFromAxisAngle(v(1,0,0),-i*.1)}));assert.ok(rig.position.z>3.5,`camera swung to z=${rig.position.z} at frame ${i}`);}
});
