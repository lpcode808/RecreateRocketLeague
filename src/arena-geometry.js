import { FIELD as F } from './config.js';
// Curved transitions between the walls and the floor, and the walls and the ceiling.
// Rendering and collision build from these same samples, so what you see is what you hit.
const SEGMENTS=16;
const quarter=Array.from({length:SEGMENTS+1},(_,i)=>{const a=i/SEGMENTS*Math.PI/2;return [F.ramp*(1-Math.sin(a)),F.ramp*(1-Math.cos(a))];}); // [distance from wall, height]
const strip=(rows,cols)=>{const faces=[];for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){const i=row*(cols+1)+col,j=i+cols+1;faces.push(i,j,i+1,i+1,j,j+1);}return faces;};
const mesh=(points,faces)=>({vertices:new Float32Array(points.flat()),indices:new Uint32Array(faces)});

function straightCurve(axis,sign,start,end,top){
  const limit=axis==='x'?F.x:F.z,at=(d,y,l)=>axis==='x'?[sign*d,y,l]:[l,y,sign*d];
  const points=quarter.flatMap(([gap,rise])=>[start,end].map(l=>at(limit-gap,top?F.height-rise:rise,l))),faces=strip(SEGMENTS,1);
  // Close the ends beside the goal mouths: left open, a car could drive in behind the
  // ramp surface and wedge there.
  if(!top)for(const [side,l]of[start,end].entries())if(Math.abs(Math.abs(l)-F.goalWidth/2)<1e-6){const corner=points.push(at(limit,0,l))-1;for(let i=0;i<SEGMENTS;i++)faces.push(corner,i*2+side,i*2+2+side);}
  return mesh(points,faces);
}
function cornerCurve(sx,sz,top){
  const points=quarter.flatMap(([gap,rise])=>Array.from({length:SEGMENTS+1},(_,col)=>{
    const b=col/SEGMENTS*Math.PI/2,r=F.corner-gap;return [sx*(F.x-F.corner+r*Math.cos(b)),top?F.height-rise:rise,sz*(F.z-F.corner+r*Math.sin(b))];
  }));
  return mesh(points,strip(SEGMENTS,SEGMENTS));
}
export function arenaCurves(){
  const curves=[],x=F.x-F.corner,z=F.z-F.corner,half=F.goalWidth/2;
  for(const s of[-1,1]){
    curves.push({top:false,...straightCurve('x',s,-z,z,false)},{top:true,...straightCurve('x',s,-z,z,true)},{top:true,...straightCurve('z',s,-x,x,true)});
    curves.push({top:false,...straightCurve('z',s,-x,-half,false)},{top:false,...straightCurve('z',s,half,x,false)});
    for(const t of[-1,1])for(const top of[false,true])curves.push({top,...cornerCurve(s,t,top)});
  }
  return curves;
}

export function arenaSolids(){
  const boxes=[],t=2,box=(half,position,yaw)=>boxes.push({half,position,yaw});
  box([F.x+6,t,F.z+F.goalDepth+6],[0,-t,0]);box([F.x+6,t,F.z+F.goalDepth+6],[0,F.height+t,0]);
  for(const s of[-1,1]){
    box([t,F.height/2,F.z+4],[s*(F.x+t),F.height/2,0]);
    const flank=(F.x-F.goalWidth/2)/2+2;
    for(const x of[-1,1]){
      box([flank,F.height/2,t],[x*(F.goalWidth/2+flank),F.height/2,s*(F.z+t)]);
      box([t,F.goalHeight/2+1,F.goalDepth/2+1],[x*(F.goalWidth/2+t),F.goalHeight/2,s*(F.z+F.goalDepth/2+1)]);
    }
    box([F.goalWidth/2,(F.height-F.goalHeight)/2,t],[0,(F.height+F.goalHeight)/2,s*(F.z+t)]);
    box([F.goalWidth/2+4,F.goalHeight/2+1,t],[0,F.goalHeight/2,s*(F.z+F.goalDepth+t)]);
    box([F.goalWidth/2+4,t,F.goalDepth/2+1],[0,F.goalHeight+t,s*(F.z+F.goalDepth/2+1)]);
  }
  // The wall face, not the centre of its box, sits on the corner radius; otherwise
  // the corner juts into the straight wall as a ledge that slows wall driving.
  const panels=12;
  for(const sx of[-1,1])for(const sz of[-1,1])for(let i=0;i<panels;i++){
    const a=(i+.5)/panels*Math.PI/2,r=F.corner+t;
    box([t,F.height/2,F.corner*Math.tan(Math.PI/4/panels)+.02],[sx*(F.x-F.corner+r*Math.cos(a)),F.height/2,sz*(F.z-F.corner+r*Math.sin(a))],-sx*sz*a);
  }
  const curves=arenaCurves(),vertices=[],indices=[];
  for(const c of curves){const base=vertices.length/3;for(const v of c.vertices)vertices.push(v);for(const i of c.indices)indices.push(i+base);}
  return {boxes,curves:{vertices:new Float32Array(vertices),indices:new Uint32Array(indices)}};
}

// Nearest legal position for a point that must stay `inset` inside the playable
// volume, or null when it already is. Exact for walls, corners, ramps and goals.
export function containPoint(point,inset=0){
  const p={x:point.x,y:point.y,z:point.z},sx=Math.sign(p.x)||1,sz=Math.sign(p.z)||1;
  const inGoal=Math.abs(p.z)>F.z&&Math.abs(p.x)<F.goalWidth/2+1.5&&p.y<F.goalHeight+1.5;
  const mouth=Math.abs(p.x)<F.goalWidth/2&&p.y<F.goalHeight;
  p.y=Math.min(Math.max(p.y,inset),(inGoal?F.goalHeight:F.height)-inset);
  if(inGoal){
    p.x=sx*Math.min(Math.abs(p.x),F.goalWidth/2-inset);p.z=sz*Math.min(Math.abs(p.z),F.z+F.goalDepth-inset);
  }else{
    // Reduce the wall outline to "distance outside" plus an outward direction, then
    // treat each curve as the same quarter circle all the way round.
    const dx=Math.abs(p.x)-(F.x-F.corner),dz=Math.abs(p.z)-(F.z-F.corner);let nx=0,nz=0,wall;
    if(dx>0&&dz>0){const d=Math.hypot(dx,dz);nx=sx*dx/d;nz=sz*dz/d;wall=F.corner-d;}
    else if(F.x-Math.abs(p.x)<F.z-Math.abs(p.z)||mouth){nx=sx;wall=F.x-Math.abs(p.x);}
    else{nz=sz;wall=F.z-Math.abs(p.z);}
    let push=Math.max(0,inset-wall);
    const near=wall+push,fromCeiling=F.height-p.y,rise=Math.min(p.y,fromCeiling);
    if(near<F.ramp&&rise<F.ramp&&!(mouth&&p.y<F.ramp)){
      const a=F.ramp-near,b=F.ramp-rise,d=Math.hypot(a,b),limit=F.ramp-inset;
      if(d>limit){push+=a-a*limit/d;p.y+=(b-b*limit/d)*(fromCeiling<p.y?-1:1);}
    }
    p.x-=nx*push;p.z-=nz*push;
  }
  return Math.hypot(p.x-point.x,p.y-point.y,p.z-point.z)>1e-4?p:null;
}
