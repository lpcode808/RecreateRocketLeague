import { goalBound } from './predict.js';
// Match statistics. A shot is a touch that puts the ball on course for the opposing
// goal; a save is a touch that takes it off course for the toucher's own goal.
export class Stats{
  constructor(){this.reset();}
  reset(){this.teams=[0,1].map(()=>({goals:0,shots:0,saves:0,touches:0,demos:0}));this.threat=null;this.pending=null;}
  kickoff(){this.threat=null;this.pending=null;}
  // Called on contact; the result is judged a few ticks later, once the ball has left the car.
  touch(team){this.teams[team].touches++;this.pending={team,ticks:8,before:this.threat};}
  update(ball){
    if(!this.pending||--this.pending.ticks>0)return null;
    const {team,before}=this.pending,opponent=1-team;this.pending=null;
    this.threat=goalBound(ball.translation(),ball.linvel());
    if(before===opponent&&this.threat!==opponent){this.teams[team].saves++;return {type:'save',team};}
    if(this.threat===team&&before!==team){this.teams[team].shots++;return {type:'shot',team};}
    return null;
  }
  // A goal nobody was credited a shot for still counts as one.
  goal(team,lastTouch){const own=lastTouch!==null&&lastTouch!==undefined&&lastTouch!==team;this.teams[team].goals++;if(!own&&this.threat!==team)this.teams[team].shots++;this.kickoff();return own;}
  demo(team){this.teams[team].demos++;}
}
