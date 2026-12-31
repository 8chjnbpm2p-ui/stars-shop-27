import {Race,limit} from './sim.js?v=53r1';

// A renderer-only reconstruction. The existing relay supplies authoritative
// position, speed, time and the other player's car. It does NOT send NPCs,
// health, pickups, steering or controls. Never simulate a spectator as a
// racer, never send its progress, and don't fabricate remote scores/health.
export function createSpectatorScene(track,vehicle,playerNumber,condition){
  const scene=new Race(track,{carId:vehicle?.carId,tuningVisuals:vehicle?.tuningVisuals,playerNumber,condition});
  scene.policeCars=[];scene.cells=[];scene.coins=[];scene.introProgress=1;
  scene.peer=null;scene.pursued=false;scene.spectatorInitialized=false;
  return scene;
}
export function followSpectator(scene,peer,dt,ageSeconds){
  if(!peer||![peer.d,peer.x,peer.speed,peer.time].every(Number.isFinite)||peer.d<0||peer.time<0)return false;
  const elapsed=limit(Number.isFinite(dt)?dt:0,0,.12);
  const age=peer.done?0:limit(Number.isFinite(ageSeconds)?ageSeconds:0,0,.18);
  const speed=limit(peer.speed,0,96),x=limit(peer.x,-5.58,5.58);
  const d=limit(peer.d+speed*age,0,scene.route.length);
  const blend=1-Math.exp(-elapsed*13);
  if(!scene.spectatorInitialized||peer.done||Math.abs(d-scene.d)>65){
    scene.d=d;scene.x=scene.cameraX=x;scene.speed=scene.cameraSpeed=speed;
    scene.vel=0;scene.spectatorInitialized=true;
  }else{
    const oldX=scene.x;
    scene.d=Math.max(scene.d,scene.d+(d-scene.d)*blend);
    scene.x+=(x-scene.x)*blend;
    scene.speed+=(speed-scene.speed)*blend;
    scene.vel=elapsed>0?limit((scene.x-oldX)/elapsed,-11,11):0;
    scene.cameraX+=(scene.x-scene.cameraX)*blend;
    scene.cameraSpeed+=(scene.speed-scene.cameraSpeed)*blend;
  }
  scene.time=Math.max(scene.time,peer.time+age);
  // Scenic traffic only: fill deterministic road rows in the observed region.
  // No collision, scoring, pickup, police or local movement simulation.
  for(const car of scene.cars)if(!car.wreck)car.z+=car.v*elapsed;
  scene.fill();scene.cars=scene.cars.filter(c=>c.z>=scene.d-24&&c.z<=scene.d+420);
  scene.cells=[];scene.coins=[];
  return true;
}
