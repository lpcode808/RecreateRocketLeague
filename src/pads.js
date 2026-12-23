import { PAD, PAD_POSITIONS } from './config.js';
// Boost pad state, separate from how pads are drawn.
export class BoostPads{
  constructor(){this.items=PAD_POSITIONS.map(p=>({...p,cooldown:0}));}
  reset(){for(const p of this.items)p.cooldown=0;}
  update(dt,cars,onPickup){
    for(const pad of this.items){
      pad.cooldown=Math.max(0,pad.cooldown-dt);if(pad.cooldown>0)continue;
      const {radius,amount,cooldown}=pad.large?PAD.large:PAD.small;
      let taker=null,nearest=radius;
      for(const car of cars){
        if(car.absent||car.demoTime>0||car.boost>=100)continue;
        const p=car.body.translation(),distance=Math.hypot(p.x-pad.x,p.z-pad.z);
        if(p.y<PAD.height&&distance<nearest){nearest=distance;taker=car;}
      }
      if(taker){taker.boost=Math.min(100,taker.boost+amount);pad.cooldown=cooldown;onPickup?.(taker,pad);}
    }
  }
}
