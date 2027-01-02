import {Forge,graphite,iron,ice,night,ceramic,lime,light,matte,shell,accent,glow,glass,foam,alloy,white} from './forge.mjs';

// Front is +X, up is +Y. Each emitter has a different silhouette and
// moving energy cell. There are no parts derived from a real weapon.
export const emitters=[
  {name:'pulsar',tip:1.16,grip:.38,back:-.38,cell:.12},
  {name:'vortex',tip:.83,grip:.30,back:-.29,cell:.01},
  {name:'zenith',tip:1.57,grip:.55,back:-.44,cell:.27},
  {name:'spark',tip:.56,grip:.20,back:-.15,cell:-.21}
];

export function buildBlaster(id){
  const a=emitters[id],f=new Forge(a.name);
  const box=f.box.bind(f),panel=f.panel.bind(f),shaft=f.barrel.bind(f),loop=f.loop.bind(f);
  const both=fn=>{fn(-1);fn(1)};
  const label=(x,y,z,w=.1)=>{
    both(s=>{
      for(let i=0;i<3;i++)box(x-w*.4+i*w*.38,y,s*z,w*.19,w*(.5+i*.13),.005,i===2?light:ice,i===2?glow:alloy,0,.41);
    });
  };
  const bolts=(coords,z)=>both(s=>{
    for(const [x,y] of coords){
      shaft(x,y,z*s,.014,.009,night,foam,'z',8);
      shaft(x,y,(z+.006)*s,.01,.005,iron,alloy,'z',6);
      box(x,y,(z+.009)*s,.011,.0026,.002,night,matte,0,.7);
    }
  });
  const grooves=(x,y,z,count,step,w,h,tilt=0)=>both(s=>{
    for(let i=0;i<count;i++){
      box(x+i*step,y,z*s,w,h,.009,night,foam,.002,tilt);
      box(x+i*step+.002,y-h*.12,(z+.004)*s,w*.63,h*.41,.004,iron,alloy,0,tilt);
    }
  });
  const ring=(x,r,d,c,t=alloy,y=0)=>shaft(x,y,0,r,d,c,t,'x',16);
  const muzzle=(x,r,y=0)=>{
    ring(x-.017,r,.035,iron,alloy,y);
    ring(x+.005,r*.82,.016,night,foam,y);
    loop(x+.017,y,0,r*.61,r*.083,light,glow);
    ring(x+.015,r*.41,.01,0x92eee7,glass,y);
  };
  f.joint(0);
  // Angular grip and a recessed magnetic coupler.
  const g=a.back;
  panel([[g-.095,-.06],[g+.09,-.07],[g-.015,-.43],[g-.165,-.405],[g-.115,-.235]],0,.136,night,foam,.012);
  both(s=>{
    panel([[g-.075,-.196],[g+.014,-.197],[g-.037,-.39],[g-.135,-.372]],s*.071,.014,graphite,matte);
    for(let i=0;i<5;i++)box(g-.052-.007*i,-.24-.028*i,s*.081,.071,.011,.012,night,foam,0,.23);
  });
  box(g-.088,-.42,0,.177,.047,.164,iron,alloy,.012,.14);
  box(g-.092,-.442,0,.149,.015,.139,lime,accent,.004,.14);
  if(id!==3){
    box(a.grip,-.173,0,.295,.093,.159,night,foam,.028,.055);
    for(let i=0;i<8;i++)box(a.grip-.124+.033*i,-.205,0,.017,.057,.168,graphite,matte,.005,.18);
  }
  if(id===0){
    // Pulsar — split ceramic carriage around a floating longitudinal core.
    panel([[-1.04,.114],[-.904,.191],[-.65,.177],[-.41,.068],[-.35,-.032],[-.54,-.053],[-.67,-.128],[-.957,-.196],[-1.04,-.158]],0,.198,graphite,matte,.014);
    box(-1.046,-.008,0,.065,.383,.224,night,foam,.024);
    box(-1.08,.013,0,.014,.278,.15,iron,alloy,.006);
    both(s=>{
      panel([[-1.008,.11],[-.893,.166],[-.67,.148],[-.48,.077],[-.63,.033],[-.838,.068],[-.997,-.08]],s*.11,.03,ceramic,shell);
      panel([[-.945,-.096],[-.82,.016],[-.604,-.024],[-.73,-.087]],s*.113,.021,lime,accent);
      box(-.846,-.026,s*.133,.106,.012,.012,light,glow,0,.58);
    });
    panel([[-.56,.123],[-.34,.207],[.171,.19],[.38,.109],[.42,-.06],[.198,-.171],[-.177,-.145],[-.274,-.083],[-.537,-.084]],0,.247,iron,alloy,.014);
    both(s=>{
      panel([[-.529,.108],[-.345,.185],[-.046,.174],[.024,.105],[-.083,-.012],[-.36,-.047],[-.482,-.028]],s*.135,.04,ceramic,shell,.008);
      panel([[-.29,.167],[-.179,.167],[-.284,-.027],[-.404,-.019]],s*.158,.008,lime,accent,.002);
      panel([[-.09,.027],[.03,.153],[.288,.084],[.197,-.088],[-.118,-.092]],s*.148,.042,graphite,matte);
      box(.072,.008,s*.173,.225,.076,.017,night,glass,.013,.028);
      for(let i=0;i<6;i++)box(-.012+i*.034,.006+i*.001,s*.184,.019,.044,.006,light,glow,0,-.19);
    });
    label(-.168,.093,.166,.094);
    bolts([[-.476,.08],[-.069,.13],[-.387,.006]],.16);
    ring(.704,.087,.837,night,foam);
    ring(.642,.097,.637,iron,alloy);
    ring(.635,.102,.55,light,glow);
    for(const x of [.344,.42,.486,.74,.808,.875,.956])ring(x,.109,.029,graphite);
    both(s=>{
      panel([[.176,.171],[.468,.211],[.948,.158],[1.048,.081],[.926,.053],[.474,.097],[.306,.043]],s*.074,.113,ceramic,shell,.009);
      panel([[.253,-.103],[.48,-.067],[.894,-.096],[1.032,-.071],[.884,-.166],[.428,-.178]],s*.075,.122,ceramic,shell,.008);
      box(.675,.161,s*.137,.344,.022,.01,lime,accent,0,-.11);
      box(.636,-.144,s*.14,.333,.012,.012,graphite,matte,0,.016);
    });
    box(.783,.139,0,.57,.075,.089,graphite,matte,.012,-.10);
    grooves(.352,.143,.14,4,.049,.018,.072,-.21);
    bolts([[.294,-.11],[.88,-.129],[.899,.113]],.144);
    ring(.958,.145,.083,lime,accent);ring(1.035,.122,.104,graphite);
    ring(1.087,.126,.025,light,glow);ring(1.118,.134,.04,night,matte);
    muzzle(a.tip,.13);
  }else if(id===1){
    // Vortex — short, rounded twin-channel impeller.
    panel([[-.79,.21],[-.545,.208],[-.288,.104],[-.37,-.013],[-.54,-.061],[-.72,-.24],[-.809,-.216]],0,.187,night,foam,.017);
    both(s=>{
      panel([[-.742,.163],[-.555,.16],[-.339,.124],[-.51,.026],[-.75,-.108]],s*.106,.03,lime,accent);
      box(-.63,.064,s*.125,.169,.031,.011,night,matte,.009,.5);
    });
    panel([[-.543,.146],[-.34,.234],[.391,.221],[.585,.129],[.724,-.041],[.461,-.159],[.044,-.196],[-.393,-.116]],0,.254,graphite,matte,.014);
    for(const y of [-.058,.09]){
      ring(.593,.092,.435,iron,alloy,y);ring(.659,.096,.061,lime,accent,y);
      ring(.757,.09,.052,night,matte,y);ring(.798,.092,.02,light,glow,y);
      muzzle(a.tip,.086,y);
    }
    for(const s of [-1,1]){
      panel([[-.489,.098],[-.347,.213],[.141,.212],[.013,.134],[-.332,.082],[-.27,-.09],[-.41,-.071]],s*.138,.045,ceramic,shell,.008);
      panel([[.104,.114],[.239,.21],[.499,.169],[.644,.094],[.516,-.064],[.172,-.097]],s*.143,.055,ceramic,shell);
      shaft(-.052,.037,s*.159,.185,.136,iron,alloy,'z',14);
      shaft(-.052,.037,s*.223,.147,.041,night,glass,'z',16);
      loop(-.052,.037,s*.247,.119,.014,light,glow,'z');
      for(let k=0;k<8;k++){
        const a=k*Math.PI/4;
        box(-.052+Math.cos(a)*.1,.037+Math.sin(a)*.1,s*.262,.068,.023,.024,lime,accent,.006,a+.55);
      }
      shaft(-.052,.037,s*.251,.055,.036,lime,accent,'z',6);
      box(.31,-.053,s*.177,.204,.019,.011,light,glow,0,.12);
    }
    grooves(.248,.091,.177,5,.047,.018,.117,-.33);
    label(-.35,.151,.17,.084);bolts([[.195,.103],[.505,.087]],.184);
    for(let i=0;i<7;i++)box(.037+i*.062,.231,0,.039,.037,.147,iron,alloy,.004);
  }else if(id===2){
    // Zenith — tall optical arch and asymmetric forked guide rails.
    panel([[-1.213,.147],[-1.075,.23],[-.542,.137],[-.396,.045],[-.563,-.028],[-.966,-.126],[-1.14,-.24],[-1.219,-.206]],0,.186,graphite,matte,.018);
    box(-1.227,0,0,.08,.464,.217,night,foam,.03);
    both(s=>{
      panel([[-1.16,.15],[-1.068,.194],[-.586,.105],[-.786,.049],[-1.019,.084],[-1.16,-.097]],s*.1,.028,ceramic,shell);
      box(-.926,.006,s*.113,.32,.021,.017,light,glow,.003,.17);
    });
    panel([[-.69,.114],[-.503,.176],[.286,.16],[.577,.052],[.47,-.102],[-.085,-.164],[-.35,-.089],[-.536,-.079]],0,.216,graphite,matte,.015);
    both(s=>{
      panel([[-.622,.079],[-.468,.152],[.22,.147],[.138,.053],[-.319,-.038],[-.484,-.053]],s*.112,.05,ceramic,shell);
      panel([[-.237,-.04],[-.073,.066],[.348,.087],[.275,-.093],[-.051,-.133]],s*.125,.048,lime,accent);
      box(.107,-.012,s*.158,.204,.032,.017,night,glass,.004,.074);
      box(.103,-.011,s*.17,.178,.01,.01,light,glow,0,.074);
    });
    label(-.344,.074,.146,.11);grooves(-.208,.108,.145,6,.051,.02,.051,-.51);
    bolts([[-.489,.049],[.133,.119]],.145);
    ring(.95,.072,1.177,iron);ring(.945,.076,.936,light,glow);
    for(let i=0;i<11;i++)ring(.533+i*.075,.086,.016,graphite);
    both(s=>{
      panel([[.281,.123],[.51,.194],[1.357,.134],[1.522,.08],[1.17,.064],[.641,.085],[.428,.019]],s*.094,.068,ceramic,shell,.006);
      panel([[.285,-.093],[.479,-.068],[1.461,-.105],[1.26,-.154],[.448,-.173]],s*.085,.079,iron,alloy,.006);
      box(.823,.145,s*.133,.646,.019,.009,lime,accent,.002,-.072);
      box(.84,-.118,s*.132,.399,.011,.01,light,glow,.002,-.026);
    });
    ring(1.329,.117,.146,graphite);ring(1.456,.089,.084,lime,accent);
    ring(1.523,.11,.067,night);muzzle(a.tip,.106);
    box(-.122,.215,0,.412,.142,.146,night,matte,.024);
    ring(-.092,.106,.663,graphite,alloy,.332);
    ring(-.295,.124,.186,iron,alloy,.332);ring(.237,.146,.194,ceramic,shell,.332);
    ring(-.416,.131,.084,night,foam,.332);
    for(let i=0;i<5;i++)ring(.075+i*.021,.122,.011,lime,accent,.332);
    ring(-.461,.097,.008,0x338686,glass,.332);
    loop(-.462,.332,0,.092,.006,light,glow);
  }else{
    // Spark — compact crescent chassis with a side induction ring.
    panel([[-.393,.123],[-.318,.192],[.298,.183],[.483,.108],[.51,-.087],[.328,-.142],[-.132,-.148],[-.346,-.086]],0,.208,graphite,matte,.016);
    ring(.449,.105,.19,iron);ring(.509,.109,.03,light,glow);muzzle(a.tip,.106);
    both(s=>{
      panel([[-.361,.118],[-.293,.166],[.29,.158],[.462,.103],[.341,.014],[.136,.036],[-.036,-.073],[-.321,-.062]],s*.112,.037,ceramic,shell,.009);
      panel([[.029,-.053],[.134,.003],[.419,-.012],[.338,-.103],[.102,-.108]],s*.126,.038,lime,accent);
      shaft(-.14,.039,s*.137,.102,.035,night,glass,'z');
      loop(-.14,.039,s*.162,.073,.011,light,glow,'z');
      shaft(-.14,.039,s*.17,.041,.011,iron,alloy,'z',6);
      box(.283,-.046,s*.153,.139,.014,.011,night,foam,.003,.08);
    });
    label(.065,.087,.14,.098);grooves(.189,.103,.137,4,.046,.021,.079,.29);
    bolts([[-.318,.056],[.392,.092]],.138);
    box(.034,-.169,0,.225,.066,.151,graphite,matte,.007);
  }
  if(id!==2){
    const h=id===1?.256:.208,x=id===3?-.197:-.168;
    box(x,h,0,.29,.039,.189,graphite,alloy,.012);
    both(s=>{
      box(x,h+.065,s*.084,.084,.116,.028,iron,alloy,.011,-.16);
      box(x-.046,h+.085,s*.084,.014,.026,.021,light,glow,.001);
    });
    box(x+.013,h+.121,0,.082,.023,.171,graphite,matte,.008);
    box(x,h+.038,0,.034,.049,.018,light,glow,.005);
  }
  // Separate charge cell animated during a refill.
  f.joint(1);
  const cx=a.cell,cy=id===3?-.335:-.247;
  if(id!==3){
    box(cx,cy,0,.205,.271,.168,graphite,matte,.025,-.17);
    box(cx-.022,cy-.137,0,.225,.062,.183,iron,alloy,.013,-.17);
    for(let i=0;i<4;i++)box(cx-.012+i*.011,cy-.086+i*.04,0,.149,.018,.181,i===0?light:lime,i===0?glow:accent,0,-.17);
  }else{
    box(cx-.038,cy-.127,0,.167,.048,.152,lime,accent,.008,.14);
    box(cx-.041,cy-.149,0,.096,.021,.094,light,glow,.005,.14);
  }
  f.save();
}
