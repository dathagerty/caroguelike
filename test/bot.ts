import {Night} from '../src/sim'; import {slipAngle,speedOf} from '../src/physics';
/** crude skilled bot: accelerates to a target, flicks handbrake, catches, avoids posts */
export function playHour(n:Night,skill=1){let hb=0,dir=1,cool=0;const dt=1/60;const ev:any[]=[];
 while(n.phase==='driving'){const c=n.car,v=speedOf(c),s=slipAngle(c);
  // aim: go around a circle at radius 24 about origin offset
  let ax=-c.x*0.6,az=-c.z*0.6; for(const p of [...n.posts,...n.props]){const dx=c.x+c.vx*.7-p.x,dz=c.z+c.vz*.7-p.z,d=Math.hypot(dx,dz);if(d<10){ax+=dx/d*(10-d)*12*skill;az+=dz/d*(10-d)*12*skill}}
  const want=Math.atan2(az+Math.sin(c.heading)*18,ax+Math.cos(c.heading)*18);let e=Math.atan2(Math.sin(want-c.heading),Math.cos(want-c.heading));
  cool-=dt; if(v>8&&cool<0){hb=.55;cool=2.6;dir=e>0?1:-1} hb-=dt;
  const inp= hb>0?{throttle:0,brake:0,steer:dir,handbrake:true}:{throttle:1,brake:0,steer:Math.abs(s)>.3?-Math.sign(-s)*0.2+Math.sign(e)*.4:Math.max(-1,Math.min(1,e*2)),handbrake:false};
  n.update(dt,inp);ev.push(...n.events);n.events=[]} return ev}
