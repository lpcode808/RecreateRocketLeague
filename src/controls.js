import { readGamepad, NEUTRAL_PAD } from './gamepad.js';
const clampAxis=v=>Math.max(-1,Math.min(1,v));
const NEUTRAL_TOUCH=()=>({throttle:0,steer:0,roll:0,boost:false,drift:false,jumpHeld:false});
const ACTIONS={KeyR:'reset',KeyC:'camera',KeyB:'infinite',KeyT:'ballToCar',Escape:'pause',KeyP:'pause',KeyH:'help',KeyM:'mute'};
const HELD=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','KeyQ','KeyE','KeyX','ControlLeft','ControlRight'];
const MENU_KEYS=['Space','Enter','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];

export class Controls {
  constructor(onAction) {
    this.keys=new Set();this.jump=false;this.onAction=onAction;this.touch=NEUTRAL_TOUCH();this.pad={...NEUTRAL_PAD};this.padButtons=null;
    window.addEventListener('keydown',e=>{
      if(/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)&&e.code!=='Escape')return;
      if(e.target.closest?.('#pause-overlay')&&MENU_KEYS.includes(e.code))return;
      // macOS never reports keyup for a key pressed with Command, so it would stick.
      if(e.metaKey||e.altKey)return;
      // Ctrl is a powerslide key: Ctrl+S/D/A must steer, not save, bookmark or select.
      // Browsers reserve Ctrl+W and reload, which is why X is the documented key.
      const combo=e.ctrlKey&&!/^Control/.test(e.code);
      if(combo&&e.code==='KeyR')return;
      if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)||(combo&&(HELD.includes(e.code)||ACTIONS[e.code])))e.preventDefault();
      if(!e.repeat){
        if(e.code==='Space')this.jump=true;
        if(ACTIONS[e.code])onAction(ACTIONS[e.code]);
      }
      if(HELD.includes(e.code))this.keys.add(e.code);
    });
    window.addEventListener('keyup',e=>{if(/^Meta/.test(e.code))this.keys.clear();this.keys.delete(e.code);});
    window.addEventListener('blur',()=>{this.clear();onAction('blur');});
  }
  // Mouse buttons on the pitch follow the original PC layout: left boosts, right jumps.
  bindMouse(element){
    let lastTouch=-1e9;
    window.addEventListener('touchstart',()=>{lastTouch=performance.now();},{passive:true});
    element.addEventListener('mousedown',e=>{
      if(performance.now()-lastTouch<1000)return; // Ignore the mouse events browsers synthesize after a tap.
      if(e.button===0)this.keys.add('Mouse0');
      if(e.button===2){this.keys.add('Mouse2');this.jump=true;}
    });
    window.addEventListener('mouseup',e=>this.keys.delete('Mouse'+e.button));
    element.addEventListener('contextmenu',e=>e.preventDefault());
  }
  get ctrlHeld(){return this.keys.has('ControlLeft')||this.keys.has('ControlRight');}
  clear(){this.keys.clear();this.pad={...NEUTRAL_PAD};this.jump=false;this.clearTouch();this.onClear?.();}
  clearTouch(){this.touch=NEUTRAL_TOUCH();this.jump=false;}
  setTouch(values){if(values.jumpHeld&&!this.touch.jumpHeld)this.jump=true;Object.assign(this.touch,values);}
  // Gamepads have no events for buttons, so main polls once per frame. While paused
  // the buttons drive the menu instead of the car.
  pollGamepad(gamepads,paused,onMenu){
    const {state,pressed,buttons,connected}=readGamepad(gamepads,this.padButtons);this.padButtons=buttons;
    if(!connected||paused)this.pad={...NEUTRAL_PAD};
    if(!connected)return false;
    if(pressed.has('start'))this.onAction('pause');
    else if(paused){for(const name of['up','down','a','b'])if(pressed.has(name))onMenu?.(name);}
    else{
      this.pad=state;if(pressed.has('a'))this.jump=true;
      for(const [name,action]of Object.entries({y:'camera',down:'reset',up:'ballToCar',back:'infinite'}))if(pressed.has(name))this.onAction(action);
    }
    return true;
  }
  read(){
    const k=(...codes)=>codes.some(c=>this.keys.has(c)),axis=(plus,minus)=>Number(k(...plus))-Number(k(...minus));
    const throttle=axis(['KeyW','ArrowUp'],['KeyS','ArrowDown'])+this.touch.throttle,{pad,touch}=this;
    const input={
      throttle:clampAxis(throttle+pad.throttle),
      // Keyboard and touch share one axis for throttle and pitch; a gamepad does not.
      pitch:clampAxis(throttle+pad.pitch),
      steer:clampAxis(axis(['KeyD','ArrowRight'],['KeyA','ArrowLeft'])+touch.steer+pad.steer),
      roll:clampAxis(axis(['KeyE'],['KeyQ'])+touch.roll+pad.roll),
      boost:k('ShiftLeft','ShiftRight','Mouse0')||touch.boost||pad.boost,
      drift:k('KeyX','ControlLeft','ControlRight')||touch.drift||pad.drift,
      jumpHeld:k('Space','Mouse2')||touch.jumpHeld||pad.jumpHeld,
      jump:this.jump,
    };
    this.jump=false;return input;
  }
}
