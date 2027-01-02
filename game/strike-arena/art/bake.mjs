import {buildBlaster} from './equipment.mjs';
import {buildPilot,buildGlove} from './rig.mjs';
for(let i=0;i<4;i++)buildBlaster(i);
buildPilot();buildPilot(true);buildGlove(false);buildGlove(true);
