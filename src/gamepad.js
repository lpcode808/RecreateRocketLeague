// Standard-mapping gamepads, using Rocket League's default layout.
export const NEUTRAL_PAD=Object.freeze({throttle:0,steer:0,pitch:0,roll:0,boost:false,drift:false,jumpHeld:false});
const NAMES={0:'a',1:'b',2:'x',3:'y',4:'lb',5:'rb',8:'back',9:'start',12:'up',13:'down'};
const DEADZONE=.15;
export const deadzone=v=>Math.abs(v)<DEADZONE?0:Math.sign(v)*Math.min(1,(Math.abs(v)-DEADZONE)/(1-DEADZONE));
// Returns held state plus the buttons that went down since `previous`. A null previous
// means the pad just appeared: anything already held is not treated as a new press.
export function readGamepad(gamepads,previous){
  const pads=[...(gamepads??[])].filter(p=>p?.connected&&p.mapping==='standard');
  const pad=pads.find(p=>p.buttons.some(b=>b.pressed))??pads[0];
  if(!pad)return {connected:false,state:{...NEUTRAL_PAD},pressed:new Set(),buttons:null};
  const buttons=new Set(),value=i=>pad.buttons[i]?.value??0,held=i=>Boolean(pad.buttons[i]?.pressed);
  for(const [i,name]of Object.entries(NAMES))if(held(i))buttons.add(name);
  const [x=0,y=0]=pad.axes;if(y<-.6)buttons.add('stickUp');if(y>.6)buttons.add('stickDown');
  const pressed=new Set([...buttons].filter(name=>previous&&!previous.has(name)));
  return {connected:true,pressed,buttons,state:{
    throttle:value(7)-value(6),steer:deadzone(x),pitch:deadzone(-y),roll:Number(held(5))-Number(held(4)),
    boost:held(1),drift:held(2),jumpHeld:held(0),
  }};
}
