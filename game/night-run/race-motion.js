// In-race state only. No parts, garage, currency, save or network fields.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const unit=v=>clamp(v,0,1);
const follow=(v,to,hz,dt)=>v+(to-v)*-Math.expm1(-dt*hz);
export function motionState(){
  return {steer:0,acceleration:0,wheelTravel:0,cornerTravel:0,rearSlip:0,
    liftOff:0,push:0,shock:0,scrape:0,scrub:0,near:0,passSide:0,
    slideMetres:0,driftCharge:0,cleanExit:0,jet:0,launch:0,swing:0,lateral:0,motorLoad:0};
}

// First update the front axle, then limit lateral acceleration at the tyres.
// A countersteer should work before all the rear-wheel slip has dissipated.
export function steerCar(g,t,command,turnRate,traction,inertia,limitV){
  const m=g.motion,pace=unit(g.speed/28),quick=unit((g.speed-25)/48);
  g.roadDemand=follow(g.roadDemand,turnRate,10,t);
  const slide=g.driftPower,grip=Math.sqrt(traction),opposing=g.vel*g.axis<-.04;
  const unwind=Math.abs(command)<.04;
  const lock=(.27-.112*quick)*grip*(1+.042*g.tier);
  const corner=g.roadDemand*lock*(.61-.15*slide)*pace;
  const edge=unit((Math.abs(g.x)-4.88)/.7);
  const margin=Math.sign(g.x)*edge*.059*(1-Math.abs(g.axis));
  const target=g.axis*lock*(1+.21*slide)-corner-margin;
  const response=(opposing?14:unwind?13:7.4)*inertia*grip*(1-.24*slide);
  g.headingError=follow(g.headingError,clamp(target,-.25,.25),response,t);
  const goal=clamp(g.speed*Math.sin(g.headingError)+g.slip*2.35*slide,-limitV,limitV);
  const gripHz=(opposing?22:unwind?21:13)*traction*inertia*(1-slide*(opposing?.12:.42));
  const force=(opposing?61:43)*traction*inertia,prev=g.vel;
  g.vel+=clamp((goal-g.vel)*-Math.expm1(-gripHz*t),-force*t,force*t);
  m.lateral=follow(m.lateral,clamp((g.vel-prev)/t/32,-1,1),9,t);
  g.vel+=m.push*t;
  m.push*=Math.exp(-t*8.5);
}

export function contact(g,side,strength,police=false){
  const m=g.motion;
  m.shock=unit(strength);
  m.scrub=0;m.near=0;m.driftCharge=0;m.slideMetres=0;m.cleanExit=0;
  if(g.arcadeSteering){
    m.push=side*(police?8:12+19*m.shock)*clamp(1450/g.mass,.7,1.28);
    g.headingError*=.45;
    g.vel*=.34;
  }
}

// Each axle integrates its travelled distance in simulation time. The outer
// tyre covers a longer arc. Countersteer, wheel spin and handbrake slip affect
// the render transforms only, leaving all existing geometry intact.
export function tyreMotion(g,t,travel,keys){
  const m=g.motion,fast=unit(g.speed/60);
  const steering=-g.axis*(.36-.22*fast)+g.slip*g.driftPower*.33;
  m.steer=follow(m.steer,steering,17,t);
  const ground=Math.hypot(travel,g.vel*t);
  m.wheelTravel+=ground-travel;
  m.cornerTravel+=clamp(g.roadDemand*t*.77,-ground*.19,ground*.19);
  m.rearSlip+=ground*(.062*m.jet-.48*g.driftPower*Math.abs(g.slip)-(keys.brake?.12:0));
}

export function slideReward(g,t,travel,wasDrifting){
  const m=g.motion;
  m.cleanExit=Math.max(0,m.cleanExit-t);
  if(g.drifting){
    if(g.invul>0||Math.abs(g.x)>=5.54){
      m.driftCharge=m.slideMetres=0;
    }else if(Math.abs(g.slip)>.21&&Math.abs(g.vel)>.5&&g.speed>15){
      m.slideMetres+=travel;
      m.driftCharge=Math.min(17,m.driftCharge+travel*Math.abs(g.slip)*.52);
    }
  }else if(wasDrifting){
    if(m.slideMetres>=8&&Math.abs(g.x)<5.46&&g.invul===0){
      m.cleanExit=.73;
      const earned=Math.min(100-g.nitro,m.driftCharge);
      g.nitro+=earned;
      if(earned>=.5)g.events.push('exitSlide');
    }
    m.slideMetres=m.driftCharge=0;
  }
}

// The car turns before the camera. Heading, lean and lateral displacement
// settle independently. Look-ahead grows with speed, including over crests.
export function updateRig(g,t,keys,oldSpeed,look,bump,gradeChange){
  const m=g.motion,boost=g.boost,pace=unit(g.speed/43);
  const hit=unit(g.impact/.9)*m.shock;
  m.acceleration=follow(m.acceleration,clamp((g.speed-oldSpeed)/t,-30,26),9,t);
  m.motorLoad=follow(m.motorLoad,keys.brake?0:unit(.24+Math.max(m.acceleration,0)/12+.4*Number(boost)+.14*g.driftPower),9,t);
  m.liftOff=follow(m.liftOff,unit(-m.acceleration/20),9,t);
  m.jet=follow(m.jet,Number(boost),boost?13:6,t);
  m.scrape=Math.max(0,m.scrape-t);
  m.scrub=follow(m.scrub,Number(g.arcadeSteering&&Math.abs(g.x)>=5.55&&g.x*g.axis>1&&g.speed>12),10,t);
  m.near=Math.max(0,m.near-t);
  m.launch=Math.max(0,m.launch-t);
  g.cameraSpeed=follow(g.cameraSpeed,g.speed,4.2,t);
  g.cameraBoost=follow(g.cameraBoost,Number(boost),boost?6.9:3.6,t);
  g.cameraX=follow(g.cameraX,g.x,10.6+2.4*g.driftPower,t);
  m.swing=follow(m.swing,clamp(-g.slip*.54-g.vel*.022,-.75,.75)*pace,5.7,t);
  const lean=clamp(-look*.145+g.vel*.0032+g.slip*.045+.013*m.lateral,-.094,.094)*pace;
  const aim=clamp(look*.29+g.driftYaw*.123-g.axis*.023,-.105,.105)*pace;
  const pitch=clamp(gradeChange*.46+bump*.2-.013*g.cameraBoost+.014*m.liftOff,-.035,.035)*pace;
  g.cameraYaw=follow(g.cameraYaw,aim,5.8,t);
  g.cameraRoll=follow(g.cameraRoll,lean,5.35,t);
  g.cameraPitch=follow(g.cameraPitch,pitch,6.2,t);
  g.chassisPitch=follow(g.chassisPitch,clamp(bump*.94-(keys.brake?.033:0)+m.acceleration*.0011-hit*.04,-.10,.10)*pace,10,t);
  g.chassisLift=follow(g.chassisLift,clamp(-bump*.84*pace,0,.105),9,t);
}
