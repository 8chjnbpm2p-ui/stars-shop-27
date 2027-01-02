import {Forge,graphite,iron,ice,night,ceramic,lime,light,matte,shell,accent,glow,glass,foam,alloy,white} from './forge.mjs';

// A ceramic exosuit with stepped plates over a dark flexible layer.
// Rigid mesh sections share a palette of fourteen transforms.
export function buildPilot(low=false){
  const f=new Forge(low?'pilot-far':'pilot',low);
  const loft=f.loft.bind(f),box=f.box.bind(f),shaft=f.barrel.bind(f);
  const both=fn=>{fn(-1);fn(1)};
  f.joint(0,0,.92,0);
  loft([[-.079,.26,.20],[-.018,.40,.271],[.126,.37,.249]],night,foam);
  loft([[.032,.445,.286],[.112,.438,.282]],iron,alloy);
  box(0,.075,.154,.136,.071,.041,graphite,matte,.016);
  box(0,.077,.181,.069,.027,.012,lime,accent,.005);
  if(!low)both(s=>{
    box(.16*s,.071,-.127,.106,.114,.072,graphite,matte,.014,.08*s);
    box(.223*s,.042,.023,.079,.145,.125,graphite,matte,.016);
    box(.226*s,.068,.084,.061,.019,.024,iron,alloy,.002);
  });
  f.joint(1,0,1.02,0);
  loft([[-.025,.342,.239],[.119,.362,.249],[.293,.549,.326],[.438,.517,.285],[.509,.278,.206]],graphite,foam,[0,0,0],[0,0,0],true);
  loft([[.111,.29,.24],[.246,.534,.384,0,.004],[.405,.554,.372],[.482,.298,.263]],ceramic,shell);
  both(s=>{
    box(s*.134,.339,.185,.233,.173,.049,lime,accent,.039,-s*.24);
    box(s*.096,.296,.219,.152,.038,.024,graphite,matte,.007,-s*.48);
    if(!low){
      box(s*.094,.303,.233,.116,.013,.012,light,glow,.002,-s*.48);
      box(s*.182,.408,-.066,.085,.098,.29,night,foam,.027,-s*.18);
      shaft(s*.179,.347,.218,.019,.015,graphite,alloy,'z',6);
      for(let i=0;i<3;i++)box(s*.207,.187+.026*i,.109,.055,.012,.056,night,foam,0,s*.46);
    }
  });
  loft([[.435,.224,.2],[.48,.325,.27],[.508,.308,.25]],night,foam);
  shaft(0,.508,0,.093,.106,iron,alloy,'y',10);
  if(!low)for(let i=0;i<3;i++)box(0,.022+i*.051,.14,.223+.019*i,.039,.044,graphite,matte,.012);
  box(0,.289,-.211,.344,.335,.135,graphite,matte,.049,.0);
  box(0,.31,-.273,.258,.182,.06,lime,accent,.022);
  box(0,.316,-.308,.183,.078,.019,night,glass,.015);
  for(const x of [-.052,0,.052])box(x,.315,-.323,.021,.046,.011,light,glow,0,-.34);

  f.joint(2,0,1.545,.025);
  loft([[.008,.19,.219,0,.035],[.057,.281,.281,0,.016],[.135,.336,.347],[.26,.343,.36],[.323,.268,.293,0,-.016],[.35,.156,.175,0,-.031]],graphite,matte);
  // The visor wraps from temple to temple, under an extended brow.
  loft([[.097,.213,.179,0,.109],[.154,.335,.278,0,.094],[.242,.342,.282,0,.081],[.263,.302,.236,0,.078]],0x15263a,glass);
  loft([[.138,.242,.169,0,.138],[.173,.312,.202,0,.143],[.197,.315,.201,0,.143],[.174,.238,.159,0,.137]],lime,glow);
  loft([[.237,.366,.447,0,.027],[.272,.354,.433,0,.023],[.34,.288,.337,0,-.006],[.371,.189,.199,0,-.024]],ceramic,shell);
  loft([[.015,.175,.137,0,.089],[.064,.245,.186,0,.101],[.102,.17,.118,0,.154]],iron,alloy);
  box(0,.067,.211,.116,.055,.029,night,foam,.013);
  box(0,.302,.217,.123,.04,.016,lime,accent,.006,.0,-.63);
  both(s=>{
    shaft(s*.176,.137,-.01,.085,.04,graphite,matte,'x',10);
    shaft(s*.199,.139,-.01,.062,.025,lime,accent,'x',8);
    if(!low){
      shaft(s*.216,.139,-.01,.026,.026,iron,alloy,'x',6);
      box(s*.132,.093,.127,.044,.115,.146,ceramic,shell,.017,s*.35,.86);
      box(s*.078,.358,-.033,.022,.022,.185,iron,alloy,.004,.0,.08);
    }
  });
  if(!low){
    box(0,.174,.248,.061,.019,.01,0xe9ffff,white,.003);
    for(let i=-1;i<2;i++)box(i*.03,.068,.225,.01,.025,.013,iron,matte,0);
    box(.118,.254,-.162,.045,.153,.049,night,foam,.006,-.21);
    box(.125,.327,-.162,.03,.037,.031,light,glow,.006);
  }

  for(const s of [-1,1]){
    const right=s<0;
    f.joint(right?3:5,s*.304,1.423,0);
    loft([[-.338,.13,.145],[-.198,.16,.181],[-.07,.176,.2],[.043,.144,.187]],night,foam);
    loft([[-.14,.194,.218,s*.032,0],[-.01,.224,.265,s*.019,0],[.056,.17,.223],[.081,.111,.167]],lime,accent);
    loft([[-.251,.16,.172],[-.212,.173,.193],[-.146,.176,.184]],ceramic,shell);
    if(!low){
      shaft(s*.119,-.058,0,.047,.035,iron,alloy,'x',6);
      shaft(s*.143,-.058,0,.029,.021,light,glow,'x',6);
      box(0,-.049,.128,.14,.032,.026,graphite,matte,.006,.21*s);
    }
    f.joint(right?4:6,s*.304,1.103,0);
    loft([[-.293,.111,.13],[-.117,.167,.186],[.03,.132,.162]],night,foam);
    loft([[-.249,.148,.148],[-.094,.178,.193],[-.057,.147,.188]],ceramic,shell);
    loft([[-.257,.143,.14],[-.216,.16,.158]],lime,accent);
    box(0,-.332,.009,.139,.185,.148,graphite,foam,.031);
    if(!low)box(s*.087,-.144,.002,.029,.104,.086,iron,alloy,.014);
    const leg=right?7:10;
    f.joint(leg,s*.127,.92,0);
    loft([[-.436,.141,.163],[-.307,.201,.218],[-.109,.214,.249],[.01,.153,.208]],night,foam);
    loft([[-.358,.16,.116,0,.062],[-.21,.199,.168,0,.059],[-.095,.196,.151,0,.071]],graphite,matte);
    box(s*.103,-.206,0,.061,.209,.161,ceramic,shell,.023,-s*.07);
    if(!low){
      box(s*.101,-.228,.084,.042,.139,.019,lime,accent,.008);
      box(0,-.133,.142,.129,.023,.023,iron,alloy,.004);
    }
    f.joint(leg+1,s*.127,.494,0);
    loft([[-.371,.122,.12],[-.166,.183,.222,0,-.039],[.042,.135,.157]],night,foam);
    loft([[-.319,.135,.133,0,.017],[-.128,.182,.147,0,.032],[-.075,.134,.114,0,.052]],graphite,matte);
    box(0,-.039,.083,.163,.172,.115,ceramic,shell,.044,-s*.09);
    if(!low)box(0,-.057,.146,.11,.028,.014,lime,accent,.003);
    shaft(0,-.296,0,.09,.048,iron,alloy,'y',9);
    f.joint(leg+2,s*.127,.128,0);
    loft([[-.107,.181,.318,0,.051],[-.051,.176,.339,0,.052],[.095,.149,.186,0,-.01]],graphite,foam);
    loft([[-.124,.192,.349,0,.059],[-.079,.187,.349,0,.059]],night,matte);
    if(!low)box(0,-.076,-.117,.113,.025,.018,lime,glow,.005);
  }
  f.joint(13,-.112,1.319,.343);
  box(0,0,.064,.146,.168,.623,graphite,matte,.032);
  box(0,.023,.273,.173,.138,.39,ceramic,shell,.025);
  shaft(0,.016,.532,.059,.222,iron,alloy,'z');
  shaft(0,.016,.587,.069,.029,lime,glow,'z');
  box(0,.036,.478,.169,.055,.09,graphite,foam,.01);
  box(0,-.117,.001,.089,.155,.106,iron,matte,.019);
  if(!low){
    box(0,.098,.022,.071,.093,.172,iron,alloy,.014);
    both(s=>box(s*.09,.011,.228,.011,.025,.209,lime,glow,.003));
  }
  f.save();
}

export function buildGlove(left){
  const f=new Forge(left?'glove-l':'glove-r'),s=left?-1:1;
  const box=f.box.bind(f);
  f.joint(0);
  // Tapered woven sleeve, metal bracer and overlapping pressure gloves.
  const along=(x,y,z,w,h,d,c,t,angle=0,tilt=.1)=>
    box(x,y,z,w,h,d,c,t,.022,angle,0,s*tilt);
  const rot=[0,s*(left?.28:.24),Math.PI*.5+.28];
  f.loft([[-.01,.152,.145],[.148,.181,.179],[.44,.208,.229],[.85,.232,.266],[1.2,.263,.271]],night,foam,rot,[-.097,-.056,.12*s],true);
  f.loft([[.091,.174,.188],[.13,.201,.226],[.356,.221,.247],[.426,.201,.231]],iron,alloy,rot,[-.097,-.056,.12*s]);
  f.loft([[.11,.188,.208],[.159,.216,.228]],lime,accent,rot,[-.097,-.056,.12*s]);
  f.loft([[.159,.223,.249],[.35,.241,.26],[.418,.199,.239]],graphite,matte,rot,[-.097,-.056,.12*s]);
  along(-.389,-.023,s*.187,.208,.055,.148,ceramic,shell,.26,.25);
  for(let i=0;i<4;i++)along(-.446+i*.035,-.001+.012*i,s*(.208-i*.006),.019,.021,.104,night,foam,.25,.22);
  along(-.426,.019,s*.185,.087,.009,.031,light,glow,.23,.27);
  f.loft([[-.117,.132,.102,-.035,s*.094],[-.069,.203,.139,-.023,s*.103],[.067,.192,.151,0,s*.103],[.123,.147,.11,.005,s*.107]],graphite,foam);
  along(-.026,.022,s*.176,.168,.144,.05,night,foam,.06);
  along(-.028,.021,s*.203,.148,.102,.031,iron,alloy,.08);
  for(let i=0;i<3;i++)box(-.066+.04*i,.026,s*.223,.021,.06,.014,i===1?lime:graphite,i===1?accent:matte,.004,-.27);
  for(let i=0;i<4;i++){
    const x=.083-i*.012,y=.089-i*.058;
    box(x,y,.113*s,.089,.057,.107,night,foam,.018,-.06,s*.04,-s*.27);
    box(x+.032,y,.034*s,.056,.053,.116,graphite,foam,.013,-.13,.08*s,.2*s);
    box(x+.004,y,.155*s,.046,.038,.039,iron,alloy,.011,.07);
  }
  box(-.054,.105,s*.08,.125,.067,.087,night,foam,.02,.43);
  box(.008,.132,s*.078,.083,.065,.072,graphite,foam,.013,-.1);
  f.save();
}
