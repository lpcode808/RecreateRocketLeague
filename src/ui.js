import { SKILLS } from './bot.js';
const ROWS=[['GOALS','goals'],['SHOTS','shots'],['SAVES','saves'],['TOUCHES','touches'],['DEMOLITIONS','demos']];
export class UI {
  constructor(onAction){
    document.body.insertAdjacentHTML('beforeend',`<div id="hud">
      <div class="venue"><span class="venue-mark">RL</span><div>CHAMPIONS FIELD<small id="venue-mode">EXHIBITION · 1V1</small></div></div>
      <div class="scoreboard" aria-label="Match score"><div class="team blue"><span id="blue-score">0</span></div><div class="clock"><span id="timer">5:00</span><small id="match-label">EXHIBITION</small></div><div class="team orange"><span id="orange-score">0</span></div></div>
      <div class="top-actions"><button id="sound" title="Toggle sound (M)" aria-label="Mute sound">♪</button><button id="help-button" title="Controls (H)" aria-label="Show controls">?</button><button id="pause-button" title="Pause (P / Esc)" aria-label="Pause game">Ⅱ</button></div>
      <div id="announcement" aria-live="polite"><div id="announce-main"></div><div id="announce-sub"></div></div>
      <div id="toast" aria-live="polite"></div>
      <div class="camera-hud"><button id="camera-button"><span id="camera-indicator"></span><strong id="camera-mode">CAR CAM</strong></button><small>PRESS <kbd>C</kbd> TO TOGGLE</small><div class="quick-controls"><kbd>W A S D</kbd> DRIVE <i>·</i> <kbd>SPACE</kbd> JUMP <i>·</i> <kbd>SHIFT</kbd> BOOST</div></div>
      <div class="boost-hud"><div id="speed">0 <small>KM/H</small></div><svg viewBox="0 0 180 180" aria-hidden="true"><circle class="boost-track" cx="90" cy="90" r="72"/><circle id="boost-ring" cx="90" cy="90" r="72"/></svg><div class="boost-number"><strong id="boost-value">33</strong><span>BOOST</span></div><button id="infinite-button" title="Toggle infinite boost (B)"><kbd>B</kbd> <span id="boost-mode">UNLIMITED OFF</span></button></div>
      <div id="bot-name">MAVERICK</div>
      <div id="ball-arrow" aria-hidden="true"><svg viewBox="0 0 40 40" width="40" height="40"><path d="M35 20 8 7l7 13-7 13z" fill="currentColor"/></svg></div>
    </div>
    <div id="pause-overlay" hidden><section class="pause-panel" role="dialog" aria-modal="true" aria-labelledby="pause-title"><div class="eyebrow">CHAMPIONS FIELD</div><h1 id="pause-title">MATCH PAUSED</h1><p id="pause-description">Take a breath. The pitch can wait.</p><table id="stats" hidden><thead><tr><th scope="col">BLUE</th><td></td><th scope="col">ORANGE</th></tr></thead><tbody></tbody></table><button class="primary" id="resume">RESUME GAME <span>→</span></button><button id="restart">RESTART MATCH</button><div class="settings-row"><label for="mode">PLAY MODE</label><select id="mode"><option value="bot">1V1 · MAVERICK</option><option value="free">FREE PLAY</option></select></div><div class="settings-row" id="difficulty-row"><label for="difficulty">DIFFICULTY</label><select id="difficulty">${Object.entries(SKILLS).map(([id,s])=>`<option value="${id}">${s.name}</option>`).join('')}</select></div><div class="settings-row"><label for="quality">GRAPHICS</label><select id="quality"><option value="high">HIGH</option><option value="performance">PERFORMANCE</option></select></div><details id="controls-details"><summary>CONTROLS</summary><dl><dt>WASD / Arrows</dt><dd>Drive and steer · pitch and yaw in the air</dd><dt>Space · right click</dt><dd>Jump · hold for height · tap again with a direction to flip</dd><dt>Shift · left click</dt><dd>Boost</dd><dt>X</dt><dd>Powerslide · turns steering into roll in the air</dd><dt>Q / E</dt><dd>Air roll left / right</dd><dt>C</dt><dd>Car cam / ball cam</dd><dt>R</dt><dd>Put the car back on its wheels</dd><dt>T</dt><dd>Bring the ball to your car (free play)</dd><dt>B</dt><dd>Unlimited boost on / off</dd><dt>P / Esc</dt><dd>Pause</dd><dt>M</dt><dd>Sound on / off</dd></dl><h2>CONTROLLER</h2><dl><dt>RT / LT</dt><dd>Accelerate / reverse</dd><dt>Left stick</dt><dd>Steer · pitch and yaw in the air</dd><dt>A / B</dt><dd>Jump / boost</dd><dt>X</dt><dd>Powerslide · air roll</dd><dt>LB / RB</dt><dd>Air roll left / right</dd><dt>Y</dt><dd>Ball cam</dd><dt>D-pad down / up</dt><dd>Recover car / bring ball (free play)</dd><dt>Start</dt><dd>Pause</dd></dl></details><small class="local-note">LOCAL EXHIBITION · BLUE TEAM</small></section></div>`);
    this.el=Object.fromEntries([...document.querySelectorAll('[id]')].map(el=>[el.id,el]));
    for(const[id,action]of Object.entries({'pause-button':'pause',resume:'pause',restart:'restart','camera-button':'camera','infinite-button':'infinite','help-button':'help',sound:'mute'}))this.el[id].addEventListener('click',()=>onAction(action));
    for(const name of['mode','quality','difficulty'])this.el[name].addEventListener('change',()=>onAction(name,this.el[name].value));
    this.el['controls-details'].insertAdjacentHTML('beforebegin',`<div class="touch-help"><p><strong>Left thumb:</strong> drag up to drive, down to reverse, sideways to steer. In the air, the stick controls pitch and yaw.</p><p><strong>Right thumb:</strong> hold BOOST or JUMP for height. Release and tap JUMP again to flip; aim with the stick. DRIFT helps with tight turns; in the air it turns steering into roll.</p><button id="recover-touch">RECOVER CAR</button> <button id="ball-touch">BALL TO CAR</button></div>`);
    document.querySelector('#recover-touch').addEventListener('click',()=>onAction('reset'));
    this.el['ball-touch']=document.querySelector('#ball-touch');this.el['ball-touch'].addEventListener('click',()=>{onAction('ballToCar');onAction('pause');});
    this.toastTime=0;this.oldAnnouncement='';this.goal=null;
    document.addEventListener('keydown',e=>{
      if(e.code!=='Tab'||this.el['pause-overlay'].hidden)return;
      const focusable=this.focusable(),first=focusable[0],last=focusable.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    });
  }
  focusable(){return [...this.el['pause-overlay'].querySelectorAll('button,select,summary')].filter(el=>el.offsetParent);}
  // Controller navigation of the pause menu. A steps through a select's options.
  navigate(button){
    if(this.el['pause-overlay'].hidden)return;
    const items=this.focusable(),at=items.indexOf(document.activeElement),current=items[at];
    if(button==='up'||button==='down')items[(at+(button==='down'?1:items.length-1)+items.length)%items.length]?.focus();
    if(button==='a'&&current){if(current.tagName==='SELECT'){current.selectedIndex=(current.selectedIndex+1)%current.options.length;current.dispatchEvent(new Event('change'));}else current.click();}
    if(button==='b'&&!this.el.resume.hidden)this.el.resume.click();
  }
  select(settings){for(const name of['mode','quality','difficulty'])this.el[name].value=settings[name];}
  muted(muted){this.el.sound.textContent=muted?'×':'♪';this.el.sound.setAttribute('aria-label',muted?'Unmute sound':'Mute sound');}
  paused(value,match,stats){
    const finished=match.phase==='finished',touch=document.body.classList.contains('touch-mode');
    this.el['pause-overlay'].hidden=!value;this.el['pause-title'].textContent=finished?(match.winner===0?'BLUE WINS':'ORANGE WINS'):match.freePlay?'FREE PLAY PAUSED':'MATCH PAUSED';
    this.el['pause-description'].textContent=finished?`Final score ${match.score[0]} to ${match.score[1]}.`:touch?'Left stick to drive. Tap JUMP, hold BOOST. More controls below.':'Take a breath. The pitch can wait.';
    this.el.restart.textContent=finished?'PLAY AGAIN':match.freePlay?'RESTART FREE PLAY':'RESTART MATCH';
    this.el['difficulty-row'].hidden=match.freePlay;this.el['ball-touch'].hidden=!match.freePlay;this.el.stats.hidden=!finished;
    if(finished)this.el.stats.tBodies[0].innerHTML=ROWS.map(([label,key])=>`<tr><td>${stats.teams[0][key]}</td><th scope="row">${label}</th><td>${stats.teams[1][key]}</td></tr>`).join('');
    this.el.resume.hidden=finished;if(value)(finished?this.el.restart:this.el.resume).focus();else document.activeElement?.blur();
  }
  toast(text){this.el.toast.textContent=text;this.toastTime=2.4;this.el.toast.classList.add('visible');}
  update(match,physics,renderer,settings,dt){
    const car=physics.cars[0];
    this.el['blue-score'].textContent=match.score[0];this.el['orange-score'].textContent=match.score[1];const seconds=match.overtime?Math.floor(match.time):Math.ceil(match.time);this.el.timer.textContent=match.freePlay?'∞':(match.overtime?'+':'')+`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
    this.el['match-label'].textContent=match.overtime?'OVERTIME':match.freePlay?'FREE PLAY':'EXHIBITION';this.el['timer'].classList.toggle('urgent',!match.freePlay&&!match.overtime&&match.time<30);
    this.el['venue-mode'].textContent=match.freePlay?'FREE PLAY':`EXHIBITION · ${SKILLS[settings.difficulty].name}`;
    this.el['boost-value'].textContent=settings.infinite?'∞':Math.round(car.boost);this.el['boost-ring'].style.strokeDashoffset=339.29*(1-car.boost/100);this.el['boost-ring'].classList.toggle('active',car.boosting);this.el['boost-mode'].textContent=settings.infinite?'UNLIMITED ON':'UNLIMITED OFF';this.el['infinite-button'].classList.toggle('enabled',settings.infinite);this.el['infinite-button'].setAttribute('aria-pressed',String(settings.infinite));
    this.el.speed.innerHTML=`${Math.round(car.speed*1.8)} <small>KM/H</small>`;this.el.speed.classList.toggle('supersonic',car.supersonic);this.el['camera-mode'].textContent=renderer.cameraMode==='ball'?'BALL CAM':'CAR CAM';this.el['camera-indicator'].classList.toggle('active',renderer.cameraMode==='ball');
    let text='',sub='';
    if(match.phase==='kickoff'){text=String(Math.max(1,Math.ceil(match.phaseTime)));sub=match.overtime?'OVERTIME · NEXT GOAL WINS':'GET READY';}
    if(match.phase==='playing'&&match.goTime>0){text='GO!';sub='';}
    if(match.phase==='goal'){text=match.freePlay?'GOAL!':match.scoringTeam===0?'YOU SCORED!':'MAVERICK SCORED!';sub=this.goal?`${this.goal.own&&!match.freePlay?'OWN GOAL · ':''}${Math.round(this.goal.speed*1.8)} KM/H`:'GOAL';}
    if(match.phase==='finished'){text=match.winner===0?'BLUE WINS':'ORANGE WINS';sub='FINAL SCORE';}
    if(text!==this.oldAnnouncement){this.el['announce-main'].textContent=text;this.el['announce-sub'].textContent=sub;this.el.announcement.className=match.phase==='goal'?'goal':'countdown';this.oldAnnouncement=text;}
    this.el.announcement.style.opacity=text?1:0;
    this.toastTime-=dt;if(this.toastTime<=0)this.el.toast.classList.remove('visible');
    this.place(renderer,match);
  }
  // Labels anchored to the 3D scene: the opponent's name, and an arrow at the screen
  // edge whenever the ball is out of view.
  place(renderer,match){
    const label=this.el['bot-name'],arrow=this.el['ball-arrow'],name=renderer.cars[1].group,point=name.position.clone();point.y+=1.9;point.project(renderer.camera);
    const seen=name.visible&&point.z<1&&Math.abs(point.x)<1&&Math.abs(point.y)<1;label.style.display=seen?'block':'none';
    if(seen){label.style.left=`${(point.x*.5+.5)*100}%`;label.style.top=`${(-point.y*.5+.5)*100}%`;}
    const view=renderer.ball.position.clone().applyMatrix4(renderer.camera.matrixWorldInverse),ahead=view.z<0,ndc=renderer.ball.position.clone().project(renderer.camera);
    const show=renderer.ball.visible&&match.phase==='playing'&&!(ahead&&Math.abs(ndc.x)<1&&Math.abs(ndc.y)<1);arrow.style.display=show?'block':'none';
    if(show){
      // Straight behind has no meaningful direction on screen, so lean on left/right.
      const x=view.x,y=ahead?view.y:Math.min(view.y,0)-Math.abs(view.z)*.4,angle=Math.atan2(-y,x),dx=Math.cos(angle),dy=Math.sin(angle),scale=Math.min(.41/Math.max(1e-6,Math.abs(dx)),(dy<0?.28:.14)/Math.max(1e-6,Math.abs(dy)));
      arrow.style.left=`${50+dx*scale*100}%`;arrow.style.top=`${50+dy*scale*100}%`;arrow.style.transform=`translate(-50%,-50%) rotate(${angle}rad)`;
    }
  }
}
