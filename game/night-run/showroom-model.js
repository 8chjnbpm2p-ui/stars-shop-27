import {finishKey} from './coachwork.js?v=44';
import {getCar} from './car-catalog.js?v=44';
import {vehicle,visualKey,rasterCar} from './garage.js?v=44';
import {importedMeshReady} from './imported-vehicle.js?v=44';

export function showroomVehicle(type,carOrVisuals,visuals){
  const named=typeof carOrVisuals==='string',raw=named?visuals:carOrVisuals??visuals;
  return vehicle(named?carOrVisuals:type,{...raw,showroom:true});
}

// Identical showroom meshes are used for catalog thumbnails.
const previews=new Map();
export const garagePreviewAngle=2.31;
export function carPreview(id,angle=garagePreviewAngle,visuals={}){
  const carId=getCar(id).id,key=carId+':'+visualKey(visuals)+finishKey(visuals)+':'+Number(importedMeshReady(carId,0));
  if(angle===garagePreviewAngle&&previews.has(key))return previews.get(key);
  const meshes=showroomVehicle(carId,{...visuals,lite:true});
  try{const c=rasterCar(meshes,angle,260,false,.48,.26);
    if(angle===garagePreviewAngle){previews.set(key,c);if(previews.size>24)previews.delete(previews.keys().next().value)}
    return c;
  }finally{for(const {geo} of meshes)geo.dispose()}
}
