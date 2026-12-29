import {getCar} from './car-catalog.js?v=27';
// Arcade targets (km/h, seconds from rest), inspired by the model classes.
// These are game-balance values, not manufacturer-certified measurements.
export const performanceProfiles=Object.freeze({
 vortex:[195,7.4],ember:[174,9.6],frost:[208,6.7],onyx:[242,5.1],titan:[171,9.8],nomad:[182,8.6],
 mirage:[224,5.6],pulse:[232,5.3],specter:[267,4.0],sable:[253,4.6],aurora:[306,3.2],comet:[322,2.7],
 matiz:[144,17.0],cobalt:[171,12.6],golf:[235,6.4],mx5:[190,9.0],yaris:[230,5.2],civic:[270,5.5],
 a110:[250,4.5],mustang:[250,4.5],challenger:[280,4.0],r34:[248,5.0],supra:[255,5.1],
 m4:[275,3.9],m5:[282,3.5],rs6:[273,3.6],r35:[284,3.0],amg:[290,3.6],r8:[294,3.2],
 c8:[296,3.0],viper:[285,3.5],gt3:[290,3.3],huracan:[298,3.0],aventador:[308,2.9], '720s':[304,2.8],
 sf90:[312,2.5],revuelto:[316,2.5],laferrari:[314,2.7],p1:[318,2.8],chiron:[325,2.4],jesko:[330,2.6],bolide:[327,2.3]
});
export function drivingPerformance(id,stats,route){
 const car=getCar(id),[top,seconds]=performanceProfiles[car.id]||performanceProfiles.vortex;
 const cap=Math.min(95,route.reach*1.18+24*Math.sqrt(1.25));
 const tuneSpeed=Number.isFinite(stats?.speed)?stats.speed/car.stats.speed:1;
 const tuneAccel=Number.isFinite(stats?.accel)?stats.accel/car.stats.accel:1;
 // Tight roads compress only the fast end; a Matiz remains much slower.
 const available=Math.min(330,(cap-5)*3.6);
 const model=top<=180?top:180+(top-180)*(available-180)/150;
 const cruise=Math.min(cap-1,model*tuneSpeed/3.6);
 const zeroTo100=seconds/tuneAccel;
 const accel=100/3.6/zeroTo100;
 const boosted=Math.min(cap,cruise+(10+.16*top)*Math.sqrt(stats?.nitro||1)/3.6);
 return {cruise,boosted,accel,zeroTo100};
}

// Stable garage presentation without mutating the saved/catalog order.
export function orderGarageCars(catalog){
 const score=car=>{const [top,seconds]=performanceProfiles[car.id]||performanceProfiles.vortex;return top+7*(18-seconds)};
 return [...catalog].sort((a,b)=>a.tier-b.tier||score(a)-score(b)||a.price-b.price||a.id.localeCompare(b.id));
}
