import test from 'node:test';
import assert from 'node:assert/strict';
import { Controls } from '../src/controls.js';
import { readGamepad } from '../src/gamepad.js';
import { loadSettings, saveSettings } from '../src/settings.js';

test('pause-menu Tab and Space retain browser defaults while gameplay jump stays buffered',()=>{
  const listeners=new Map();
  globalThis.window={addEventListener:(name,fn)=>listeners.set(name,fn)};
  try{
    const controls=new Controls(()=>{});
    const key=(code,menu=false)=>{
      const event={code,repeat:false,target:{tagName:menu?'BUTTON':'CANVAS',closest:()=>menu},prevented:false,preventDefault(){this.prevented=true;}};
      listeners.get('keydown')(event);return event;
    };
    assert.equal(key('Tab',true).prevented,false);
    assert.equal(key('Space',true).prevented,false);
    assert.equal(controls.read().jump,false);
    assert.equal(key('Space').prevented,true);
    assert.equal(controls.read().jump,true);
    assert.equal(controls.read().jump,false);
    assert.equal(controls.read().jumpHeld,true);
    listeners.get('blur')();assert.equal(controls.read().jumpHeld,false);
  }finally{delete globalThis.window;}
});

test('touch axes combine with keyboard; jump edges survive release and clear removes all held inputs',()=>{
  globalThis.window={addEventListener:()=>{}};
  try{
    const controls=new Controls(()=>{});
    controls.setTouch({throttle:.6,steer:-.5,boost:true,jumpHeld:true});
    let input=controls.read();assert.equal(input.throttle,.6);assert.equal(input.steer,-.5);assert.equal(input.boost,true);assert.equal(input.jump,true);
    assert.equal(controls.read().jump,false);
    controls.setTouch({jumpHeld:false});controls.setTouch({jumpHeld:true});controls.setTouch({jumpHeld:false});
    assert.equal(controls.read().jump,true);assert.equal(controls.read().jumpHeld,false);
    controls.keys.add('KeyW');assert.equal(controls.read().throttle,1);
    controls.clearTouch();assert.equal(controls.read().throttle,1);assert.equal(controls.read().boost,false);
    controls.setTouch({roll:1,drift:true,jumpHeld:true});controls.clear();
    assert.deepEqual(controls.read(),{throttle:0,pitch:0,steer:0,roll:0,boost:false,drift:false,jump:false,jumpHeld:false});
  }finally{delete globalThis.window;}
});

function keyboard(run){
  const listeners=new Map(),actions=[];globalThis.window={addEventListener:(name,fn)=>listeners.set(name,fn)};
  try{
    const controls=new Controls(name=>actions.push(name));
    const send=(type,code,extra={})=>{const event={code,repeat:false,target:{tagName:'CANVAS',closest:()=>false},prevented:false,preventDefault(){this.prevented=true;},...extra};listeners.get(type)(event);return event;};
    run({controls,actions,down:(code,extra)=>send('keydown',code,extra),up:(code,extra)=>send('keyup',code,extra)});
  }finally{delete globalThis.window;}
}
test('powerslide on Ctrl blocks browser shortcuts it can, and X needs none',()=>keyboard(({controls,actions,down,up})=>{
  down('KeyX');assert.equal(controls.read().drift,true);up('KeyX');assert.equal(controls.read().drift,false);
  down('ControlLeft',{ctrlKey:true});assert.equal(controls.ctrlHeld,true);
  for(const code of['KeyS','KeyD','KeyA'])assert.equal(down(code,{ctrlKey:true}).prevented,true,code);
  assert.equal(controls.read().drift,true);
  // Reload must stay a reload, not a car recovery.
  assert.equal(down('KeyR',{ctrlKey:true}).prevented,false);assert.deepEqual(actions,[]);
}));
test('Command shortcuts never leave a driving key stuck down',()=>keyboard(({controls,actions,down,up})=>{
  down('KeyW');down('MetaLeft',{metaKey:true});down('KeyR',{metaKey:true});down('KeyA',{metaKey:true});
  assert.deepEqual(actions,[]);assert.equal(controls.read().steer,0);
  up('MetaLeft');assert.equal(controls.read().throttle,0);
}));

const pad=({buttons={},axes=[0,0]}={})=>({connected:true,mapping:'standard',axes,buttons:Array.from({length:17},(_,i)=>({pressed:Boolean(buttons[i]),value:Number(buttons[i]??0)}))});
test('gamepad separates throttle from pitch, ignores stick drift, and reports each press once',()=>{
  const {state}=readGamepad([null,pad({buttons:{7:.8,1:1},axes:[.05,-1]})],new Set());
  assert.equal(state.throttle,.8);assert.equal(state.steer,0);assert.equal(state.pitch,1);assert.equal(state.boost,true);
  const first=readGamepad([pad({buttons:{0:1}})],new Set());assert.ok(first.pressed.has('a'));
  assert.equal(readGamepad([pad({buttons:{0:1}})],first.buttons).pressed.size,0);
  assert.equal(readGamepad([pad({buttons:{0:1}})],null).pressed.size,0);
  assert.equal(readGamepad([null,undefined],null).connected,false);assert.equal(readGamepad(undefined,null).connected,false);
});
test('gamepad drives the car in play and the menu while paused',()=>keyboard(({controls,actions})=>{
  const menu=[],poll=(p,paused)=>controls.pollGamepad([p],paused,b=>menu.push(b));
  poll(pad(),false);poll(pad({buttons:{0:1,6:1}}),false);
  const input=controls.read();assert.equal(input.jump,true);assert.equal(input.jumpHeld,true);assert.equal(input.throttle,-1);assert.equal(input.pitch,0);
  poll(pad({buttons:{3:1,9:1}}),false);assert.deepEqual(actions,['pause']);
  poll(pad(),true);poll(pad({buttons:{0:1,7:1}}),true);assert.deepEqual(menu,['a']);assert.equal(controls.read().throttle,0);assert.equal(controls.read().jump,false);
}));
test('settings survive a round trip and shrug off blocked or corrupt storage',()=>{
  const data={},storage={getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=v;}};
  const settings=loadSettings(storage);assert.equal(settings.difficulty,'pro');
  saveSettings(storage,{...settings,difficulty:'allstar',muted:true});assert.equal(loadSettings(storage).difficulty,'allstar');assert.equal(loadSettings(storage).muted,true);
  data['champions-field']='{"mode":"nonsense","camera":7';assert.equal(loadSettings(storage).mode,'bot');
  data['champions-field']='{"mode":"nonsense"}';assert.equal(loadSettings(storage).mode,'bot');
  assert.equal(loadSettings(null).mode,'bot');saveSettings(null,settings);
});
