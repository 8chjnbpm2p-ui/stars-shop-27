// Local panel co-ordinates. End panels run from the splitter (0) to
// the deck (1), bonnet markings run in metres back from the leading edge.
const {PI,sin,cos,abs,sign,max,min}=Math;
const dark=0x080b11,voidColor=0x040408,metal=0xb7c6d8,lens=0x52091a,red=0xff1024,white=0xe5faff;
function oval(x,y,w,h,n=16,round=1){
  const shape=v=>sign(v)*abs(v)**round;
  return Array.from({length:n},(_,i)=>[x+w*shape(cos(i*2*PI/n)),y+h*shape(sin(i*2*PI/n))]);
}
const rect=(x,y,w,h)=>[[x-w,y-h],[x+w,y-h],[x+w,y+h],[x-w,y+h]];
const path=(...p)=>Array.from({length:p.length/2},(_,i)=>p.slice(i*2,i*2+2));

export function optics({id,plan,lod,paint,accent,top,facePoint,fill,join,quad,rail,block}){
  const {L,D,E}=plan,hi=lod===2,med=lod>0;
  const is=(...names)=>names.includes(id);
  const rear=(x,y,e)=>facePoint(1,x,y,e*.38);
  const front=(x,y,e)=>facePoint(-1,x,y,e*.39);
  const hood=(x,y,e)=>top(x,y-L,e*.32);
  // A single planar fan cuts across the bumper crown. Resample large
  // badges, vents and light surrounds in their local surface coordinates.
  const polygon=(fn,s,p,c,k='trim',offset=.017)=>{
    const middle=[0,0];
    for(const q of p){middle[0]+=q[0]/p.length;middle[1]+=q[1]/p.length}
    const map=q=>fn(s*q[0],q[1],offset+.009);
    const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
    const d=mm=>max(1,Math.ceil(mm/(med?.189:.284)));
    const dist=(a,b)=>max(abs(a[0]-b[0]),abs(a[1]-b[1]));
    const n=d(max(...p.map(q=>dist(q,middle))));
    if(n===1)return fill(p.map(map),c,k);
    const loop=[];
    for(let i=0;i<p.length;i++){
      const a=p[i],b=p[(i+1)%p.length],m=d(dist(a,b));
      for(let j=0;j<m;j++)loop.push(lerp(a,b,j/m));
    }
    loop.push(loop[0]);
    let prev;
    for(let j=1;j<=n;j++){
      const pts=loop.map(q=>map(lerp(middle,q,j/n)));
      if(prev)join(prev,pts,c,k,true);else fill(pts.slice(1),c,k);
      prev=pts;
    }
  };
  function line(fn,s,p,w,c,k='trim',z=.035,loop=false){
    const coords=[];
    for(let i=0;i<p.length;i++){
      const [x,y]=p[i],a=p[i-1]||p[0];
      const n=Math.max(1,Math.ceil(Math.max(abs(x-a[0]),abs(y-a[1]))/.217));
      for(let j=1;j<=n;j++)coords.push(fn(s*(a[0]+(x-a[0])*j/n),a[1]+(y-a[1])*j/n,z+.011));
    }
    if(loop)coords.push(coords[0]);
    rail(coords,w,c,k,med?5:4);
  }
  function grille(fn,x,y,w,h,t=.1,edge=0){
    const bar=[[x-w,y-h],[x+w,y-h],[x+w*(1-t),y+h],[x-w*(1-t),y+h]];
    polygon(fn,1,bar,voidColor,'trim',.013);
    if(edge)line(fn,1,bar,.019,edge,'alloy',.022,true);
    if(hi){
      for(let j=-1;j<=1;j++){
        const end=w*(1-max(t,.02)*(.5+j*.25));
        line(fn,1,[[x-end,y+j*h*.58],[x,y+j*h*.58],[x+end,y+j*h*.58]],.008,0x414650,'trim',.024);
      }
    }
  }
  const low=is('aurora','comet','bolide','revuelto','aventador','chiron','p1','jesko','huracan','720s');
  const bridge=is('vortex','onyx','r35','mustang','yaris','challenger','r8','civic','rs6','c8','sf90','viper','golf','amg');
  if(low||bridge){
    const pts=path(-.993,.842,-.78,.944,-.36,.922,0,.91,.36,.922,.78,.944,.993,.842,.91,.551,.52,.527,0,.535,-.52,.527,-.91,.551);
    polygon(rear,1,pts,low?0x090b11:0x171823,'trim',.016);
  }
  if(low||is('laferrari','sf90','r8','c8','gt3','viper','amg')){
    polygon(rear,1,path(-.961,.04,-.92,.446,-.52,.509,0,.476,.52,.509,.92,.446,.961,.04,0,.005),dark,'carbon',.022);
  }
  const redline=(s,p,w=.037)=>line(rear,s,p,w,red,'light',.062);
  function tube(s,x,y,w,h,n=14,round=1){
    const a=oval(x,y,w,h,n,round),b=oval(x,y,w*.775,h*.762,n,round);
    const row=(p,e)=>p.concat([p[0]]).map(([u,v])=>rear(s*u,v,e));
    join(row(a,.018),row(a,.112),0x626976,'alloy',true);
    join(row(a,.112),row(b,.113),metal,'alloy');
    join(row(b,.113),row(b,.055),0x222633,'trim');
    polygon(rear,s,b,voidColor,'trim',.054);
  }
  if(E==='oval')tube(1,0,.222,.163,.103,16,.78);
  if(E==='hex')tube(1,0,.375,.175,.142,6);
  if(E==='top')tube(1,0,.679,.173,.099,12,.57);
  if(E==='box')tube(1,0,.191,.236,.093,12,.43);
  if(E==='triple')tube(1,0,.158,.064,.079);
  if(id==='chiron')redline(1,path(-.982,.756,-.69,.741,0,.74,.69,.741,.982,.756),.039);
  if(id==='gt3'){
    redline(1,path(-.92,.869,-.56,.809,0,.81,.56,.809,.92,.869),.033);
    if(med)for(let i=-3;i<=3;i++)line(rear,1,path(i*.048,.662,i*.048+.018,.662),.012,dark,'trim',.04);
  }
  if(E==='stack')for(const y of (id==='aurora'?[.665,.846]:[.562,.776]))for(const s of [-1,1])tube(s,.097,y,.079,.09,12);
  if(!low&&!is('p1','sf90','laferrari','gt3','c8','r8','viper')){
    const y=is('vortex','onyx','sable','civic','r34','r35','mustang','challenger','yaris','amg','rs6')?.352:.457;
    polygon(rear,1,rect(0,y,.192,.091),0x141a26,'trim',.036);
    if(med){
      polygon(rear,1,rect(0,y,.17,.07),0x617182,'alloy',.041);
      for(let j=-2;j<=2;j++)line(rear,1,path(j*.05,y-.03,j*.05+.01,y+.029),.012,dark,'trim',.064);
    }
  }
  for(const s of [-1,1]){
    if(E==='can'&&s===-1)tube(s,.639,.192,.091,.111);
    if(E==='one'&&s===1)tube(s,.602,.125,.049,.055);
    if(E==='dual')tube(s,.714,.154,.071,.081);
    if(E==='quad')for(const x of [.59,.752])tube(s,x,.172,.072,.087);
    if(E==='center4')for(const x of [.082,.246])tube(s,x,.155,.073,.087);
    if(E==='high')tube(s,id==='comet'?.16:is('sf90','720s')?.255:.441,id==='comet'?.735:.599,.089,.108);
    if(E==='square'||E==='pairOval')tube(s,.709,.171,.137,.091,16,E==='square'?.37:.813);
    if(E==='center'||E==='triple')tube(s,E==='center'?.099:.14,.162,.069,.083);
    if(E==='hex2')tube(s,.127,.71,.123,.139,6);
    const light=(...v)=>redline(s,path(...v));
    const ring=(x,y,w,h,round=1,thick=.031)=>{
      polygon(rear,s,oval(x,y,w+.032,h+.042,16,round),dark,'trim',.031);
      polygon(rear,s,oval(x,y,w,h,16,round),lens,'trim',.039);
      line(rear,s,oval(x,y,w,h,med?18:10,round),thick,red,'light',.062,true);
      if(hi&&round===1)polygon(rear,s,oval(x,y,w*.34,h*.34,10),0xffcaba,'lens',.058);
    };
    // Individual light signatures, including the inner rings and return edges.
    switch(id){
      case 'vortex':
        for(const y of [.665,.811]){
          polygon(rear,s,oval(.635,y,.329,.055,16,.31),lens,'trim',.041);
          redline(s,path(.341,y,.648,y,.908,y+.004),.036);
        }break;
      case 'ember':
        ring(.812,.697,.094,.175,.578,.029);
        polygon(rear,s,oval(.812,.657,.061,.041,12,.63),0xffddae,'lens',.054);break;
      case 'frost':
        polygon(rear,s,path(.468,.92,.938,.945,.975,.617,.526,.615,.478,.717),lens,'trim',.025);
        light(.493,.879,.717,.895,.949,.903,.934,.64,.638,.647,.525,.704);
        line(rear,s,path(.545,.772,.866,.779),.035,metal,'lens',.053);break;
      case 'onyx':
        for(const x of [.456,.635,.81]){
          const bar=path(x+.06,.88,x-.001,.762,x+.026,.611);
          line(rear,s,bar,.095,lens,'trim',.033);redline(s,bar,.056);
        }break;
      case 'titan':
        ring(.694,.733,.252,.092,.515);
        line(rear,s,path(.536,.735,.799,.735),.025,metal,'lens',.052);break;
      case 'nomad':
        ring(.881,.685,.077,.213,.364,.046);
        line(rear,s,path(.827,.674,.936,.674),.043,metal,'lens',.054);
        line(rear,s,path(.776,.442,.776,.951),.012,dark);
        line(rear,s,path(0,.236,.691,.236,.969,.31),.042,metal,'alloy');break;
      case 'mirage':
        polygon(rear,s,path(.363,.631,.438,.863,.896,.891,.981,.656),lens,'trim',.029);
        for(const x of [.61,.813])ring(x,.762,.081,.093,.99,.033);
        polygon(rear,s,oval(.477,.713,.044,.051,12),0xffaa39,'lens',.061);break;
      case 'pulse':
        polygon(rear,s,path(.363,.875,.908,.898,.946,.641,.499,.636,.466,.774,.352,.795),lens,'trim',.027);
        light(.382,.838,.801,.85,.926,.812,.903,.671,.511,.674,.491,.735,.417,.747);break;
      case 'specter':
        for(const x of [.546,.756])ring(x,.699,.071,.097,1,.024);
        break;
      case 'sable':
        ring(.618,.731,.232,.088,.284,.027);
        line(rear,s,oval(.619,.739,.266,.131,16,.311),.018,metal,'alloy',.07,true);
        line(rear,s,path(0,.427,.426,.425,.898,.459,.975,.519),.042,metal,'alloy',.073);break;
      case 'aurora':
        for(const [x,y] of [[.654,.754],[.803,.821],[.803,.656]])ring(x,y,.051,.062,1,.019);break;
      case 'comet':
        ring(.708,.747,.123,.154,1,.045);break;
      case 'matiz':ring(.793,.69,.131,.117,.81,.043);break;
      case 'cobalt':ring(.807,.746,.109,.195,.59,.044);light(.714,.718,.911,.737);break;
      case 'golf':light(.459,.83,.823,.839,.942,.785,.861,.673,.546,.693,.459,.83);light(.601,.778,.836,.778);break;
      case 'mx5':{
        const shell=oval(.699,.712,.239,.134,22,.81);
        polygon(rear,s,shell,dark,'trim',.029);
        polygon(rear,s,oval(.699,.712,.224,.116,20,.81),0x781424,'trim',.045);
        polygon(rear,s,oval(.78,.712,.075,.086,14),0xfa9531,'light',.056);
        polygon(rear,s,oval(.615,.712,.091,.098,16),0xe31324,'light',.06);
        line(rear,s,oval(.617,.711,.066,.071,14),.009,0xff6d59,'light',.069,true);
        break;
      }
      case 'yaris':light(.142,.753,.55,.771,.938,.853,.816,.663,.596,.621,.491,.692);break;
      case 'civic':light(.453,.719,.713,.903,.928,.848,.848,.612,.609,.555);break;
      case 'a110':light(.297,.764,.568,.721,.861,.861,.935,.854,.768,.654,.542,.656);break;
      case 'mustang':for(const x of [.501,.661,.821])redline(s,[[x+.034,.891],[x-.034,.759],[x-.003,.593]],.064);break;
      case 'challenger':ring(.516,.736,.397,.114,.4,.034);break;
      case 'r34':ring(.734,.756,.127,.14,1,.024);ring(.453,.741,.089,.098,1,.02);break;
      case 'r35':ring(.736,.729,.144,.163,1,.048);ring(.408,.68,.115,.124,1,.039);break;
      case 'supra':
        ring(.635,.712,.319,.151,.567,.021);
        for(let j=0;j<4;j++){
          const x=.415+j*.151;polygon(rear,s,oval(x,.72,.058,.089,12),j===2?metal:j===3?0xff9022:red,'light',.067);
        }break;
      case 'm4':light(.325,.731,.645,.818,.932,.819,.796,.673,.494,.655);light(.488,.707,.771,.73,.839,.778);break;
      case 'm5':light(.345,.701,.534,.77,.891,.821,.87,.668,.522,.612);light(.443,.704,.749,.739,.881,.725);break;
      case 'rs6':
        light(.167,.725,.503,.735,.684,.856,.966,.857,.837,.665,.579,.688);
        for(let j=0;j<4;j++){const x=.683+.055*j;light(x,.815,x-.045,.754)}break;
      case 'amg':ring(.661,.766,.307,.066,.67,.027);break;
      case 'r8':light(.355,.796,.916,.848,.846,.702,.494,.658,.355,.796);light(.438,.754,.813,.769);break;
      case 'c8':light(.349,.809,.776,.871,.938,.815,.839,.682,.712,.69,.643,.79);light(.394,.783,.474,.678,.604,.703);break;
      case 'viper':light(.339,.724,.567,.862,.942,.823,.827,.639,.575,.627,.339,.724);break;
      case 'gt3':polygon(rear,s,path(.397,.827,.926,.913,.913,.729,.441,.731),lens,'trim',.029);light(.496,.751,.806,.768,.915,.84);break;
      case 'huracan':for(const x of [.657,.833]){light(x,.846,x-.132,.752,x,.663);light(x-.132,.752,x-.314,.752)}break;
      case 'aventador':for(const x of [.319,.543,.767]){light(x,.862,x+.137,.749,x,.645);light(x+.137,.749,x+.205,.749)}break;
      case '720s':light(.369,.748,.639,.783,.849,.847,.959,.8,.854,.687);break;
      case 'sf90':for(const x of [.482,.787])ring(x,.744,.115,.099,.515);break;
      case 'revuelto':light(.287,.715,.728,.762,.992,.899);light(.728,.762,.966,.594);break;
      case 'laferrari':ring(.694,.741,.123,.146,1,.052);break;
      case 'p1':light(.135,.472,.493,.445,.779,.534,.965,.693,.921,.856,.788,.91,.608,.859);break;
      case 'chiron':if(med)line(rear,s,path(.449,.401,.676,.415,.916,.575),.022,metal,'alloy',.038);break;
      case 'jesko':light(.327,.697,.615,.751,.895,.867,.942,.824,.876,.767,.667,.727);line(rear,s,path(.134,.265,.556,.359,.993,.565),.022,accent,'coat',.055);break;
      case 'bolide':
        redline(s,path(.234,.617,.41,.57,.837,.987),.052);
        redline(s,path(.422,.576,.887,.152),.052);
        redline(s,path(.198,.217,.473,.576,.206,.905),.026);break;
    }
    if(!low&&!is('sable','nomad','laferrari','r8','sf90','viper','c8','r34','mx5','gt3')){
      const corner=path(.23,.404,.563,.445,.823,.453,.973,.536);
      line(rear,s,corner,.013,0x46434a,'trim',.015);
      if(med)line(rear,s,path(.213,.421,.65,.468,.915,.499),.014,paint,'coat',.018);
    }
    if(med&&!low&&!is('mx5','gt3'))line(rear,s,path(.687,.324,.883,.361),.022,lens,'trim',.044);
  }


  // Grille openings and front projectors use different panels for deep
  // vertical noses, flush headlights, running strips and pop-up housings.
  if(id==='ember'){
    const rim=oval(0,.647,.493,.253,28,.735);
    polygon(front,1,rim,voidColor);
    line(front,1,rim,.029,metal,'alloy',.038,true);
    for(let i=0;i<4;i++)line(front,1,path(-.386,.526+.082*i,0,.51+.082*i,.386,.526+.082*i),.014,metal,'alloy');
    grille(front,0,.212,.488,.085,-.114);
  }else if(id==='frost'){
    grille(front,0,.756,.357,.135,-.14,metal);
    grille(front,0,.315,.549,.194,.23);
  }else if(id==='onyx'){
    grille(front,0,.674,.59,.263,-.22,0x282b30);
    grille(front,0,.215,.619,.162,.096);
  }else if(id==='titan'){
    for(let k=-3;k<=3;k++){
      const slot=oval(k*.147,.731,.056,.151,14,.426);
      polygon(front,1,slot,dark);line(front,1,slot,.017,metal,'alloy',.043,true);
    }
    grille(front,0,.303,.561,.124,.135);
  }else if(id==='nomad'){
    grille(front,0,.674,.603,.278,.066,0x454553);
    line(front,1,path(-.537,.731,0,.726,.537,.731),.043,0x697483,'alloy',.066);
    grille(front,0,.221,.54,.093,.04,metal);
    polygon(rear,1,rect(0,.873,.116,.036),dark);
  }else if(id==='pulse')grille(front,0,.567,.371,.362,-.08,metal);
  else if(id==='sable'){
    grille(front,0,.737,.972,.19,-.02,metal);
    line(front,1,path(-.99,.391,-.61,.383,0,.376,.61,.383,.99,.391),.044,metal,'alloy',.058);
    grille(front,0,.215,.449,.063,-.087);
  }else if(id==='comet')grille(front,0,.37,.639,.308,.199,dark);
  else if(id==='mirage'||id==='specter'||id==='vortex')grille(front,0,.324,.511,.176,-.166,dark);
  else if(is('chiron','bolide')){
    const w=id==='bolide'?.198:.215;
    const arch=id==='chiron'?path(-w*.68,.155,-w,.43,-w*.961,.661,-w*.75,.837,-w*.40,.926,0,.956,w*.40,.926,w*.75,.837,w*.961,.661,w,.43,w*.68,.155):
      path(-w*.69,.136,-w,.49,-w*.929,.746,-w*.7,.89,-w*.348,.966,0,.99,w*.348,.966,w*.7,.89,w*.929,.746,w,.49,w*.69,.136);
    polygon(front,1,arch,voidColor);
    line(front,1,arch,id==='chiron'?.019:.031,id==='chiron'?metal:paint,'alloy',id==='chiron'?.031:.047,true);
    if(hi)for(let j=-3;j<=3;j++)line(front,1,path(j*.04,.179,j*.04,id==='chiron'?.81:.846),.008,0x343843);
  }else if(is('m4','m5')){
    const tall=id==='m4';
    for(const s of [-1,1]){
      const p=oval(.189,tall?.52:.742,.168,tall?.404:.157,18,.54);
      polygon(front,s,p,dark);line(front,s,p,.027,0x4c5661,'alloy',.034,true);
      if(med)for(let j=0;j<6;j++)line(front,s,path(.081+j*.043,tall?.169:.626,.089+j*.043,tall?.862:.845),.012,0x414b5b);
    }
    if(!tall)grille(front,0,.289,.44,.129,-.15);
  }else if(id==='amg'){
    const p=oval(0,.536,.565,.348,24,.566);
    polygon(front,1,p,dark);line(front,1,p,.022,metal,'alloy',.033,true);
    for(let j=-6;j<=6;j++)line(front,1,path(j*.083,.233,j*.071,.831),.017,metal,'alloy');
  }else if(is('mustang','challenger','r34','cobalt','civic','golf','rs6','r8')){
    const wide=is('r8','rs6');
    grille(front,0,wide?.49:.736,id==='challenger'?.978:wide?.576:.521,wide?.341:.151,is('r34','golf')?-.14:.149,wide||id==='cobalt'?metal:dark);
    if(!wide)grille(front,0,.266,.539,.132,.133);
    if(id==='golf'||id==='civic')line(front,1,path(-.794,.729,-.351,.694,0,.68,.351,.694,.794,.729),.024,accent,'coat');
  }else if(is('r35','yaris')){
    grille(front,0,.444,.578,.355,.245,0x282b34);
    if(id==='r35')for(const s of [-1,1]){
      line(front,s,path(0,.599,.263,.618,.362,.794),.037,metal,'alloy',.045);
      line(front,s,path(.764,.519,.939,.554),.023,white,'light',.034);
    }
  }
  else if(id==='matiz'){
    const p=path(-.991,.919,-.68,.881,0,.843,.68,.881,.991,.919,.967,.09,.83,.057,-.83,.057,-.967,.09);
    polygon(front,1,p,0x323943,'trim',.02);
    grille(front,0,.297,.43,.123,.093);
    for(const s of [-1,1]){
      polygon(front,s,oval(.728,.719,.145,.059,16,.51),0xff9e2e,'light',.055);
      polygon(front,s,oval(.703,.299,.113,.056,14,.67),dark,'trim',.054);
    }
  }
  else if(id==='viper')grille(front,0,.424,.539,.317,.233,dark);
  else if(is('sf90','c8','laferrari'))grille(front,0,.347,.454,.237,.332,dark);
  else if(id==='gt3')grille(front,0,.285,.566,.247,-.018);
  else if(id==='mx5'){
    const mouth=oval(0,.302,.466,.151,28,.8).map(([x,t])=>[x,t+.24*x*x]);
    polygon(front,1,mouth,voidColor,'trim',.018);
    line(front,1,mouth,.014,0x282327,'trim',.032,true);
    if(hi)for(const h of [.236,.306,.376])line(front,1,[[-.344,h+.008],[0,h],[.344,h+.008]],.006,0x353843,'trim',.031);
    polygon(rear,1,oval(0,.867,.142,.022,14,.52),red,'light',.049);
    line(rear,1,path(-.976,.484,-.48,.479,0,.48,.48,.479,.976,.484),.007,0x433421,'trim',.018);
  }
  else grille(front,0,.313,is('gt3','sf90')?.467:.384,.172,.263);
  for(const s of [-1,1]){
    if(!is('mx5','ember','sable','mirage','vortex','specter','matiz')){
      const sports=is('sf90','laferrari','c8','viper');
      const vent=id==='chiron'?path(.318,.104,.388,.447,.536,.562,.776,.565,.923,.503,.958,.336,.881,.136):
        sports?path(.523,.088,.613,.566,.975,.699,.928,.135):id==='gt3'?path(.496,.046,.512,.462,.939,.528,.975,.064):low?path(.296,.091,.459,.631,.971,.801,.826,.104):path(.566,.131,.621,.432,.918,.463,.946,.125);
      polygon(front,s,vent,dark,'trim',.023);
      if(hi)for(let i=0;i<3;i++){
        const h=.206+i*.072;
        line(front,s,path(low?.445:.646,h,.873,h+.02),.012,0x303640,'trim',.031);
      }
    }
    const drl=(...v)=>line(hood,s,path(...v),.029,white,'light',.045);
    const lamp=(p)=>polygon(hood,s,p,0x131d2d,'trim',.028);
    const dot=(x,y,w,h,round=1)=>{
      const p=oval(x,y,w,h,med?18:10,round);
      lamp(p);
      line(hood,s,p,.021,0x849bb3,'alloy',.038,true);
      line(hood,s,oval(x,y,w*.72,h*.77,14,round),.023,white,'light',.053,true);
      if(hi){
        polygon(hood,s,oval(x,y,w*.48,h*.46,14),0x5a748e,'alloy',.054);
        polygon(hood,s,oval(x,y,w*.29,h*.28,14),0xb6d0f1,'lens',.074);
      }
    };
    switch(id){
      case 'vortex':
        lamp(path(.374,.038,.818,.064,.914,.329,.535,.315));
        line(hood,s,path(.458,.103,.727,.129,.85,.178),.023,white,'light',.054);
        for(const x of [.602,.766])polygon(hood,s,oval(x,.202,.06,.066,12),0x93b4ca,'alloy',.052);
        polygon(front,s,oval(.766,.703,.166,.054,12,.47),0xffbd62,'light',.046);break;
      case 'ember':{
        const rim=oval(.708,.796,.155,.175,18,.93);
        polygon(front,s,rim,dark);
        line(front,s,rim,.019,metal,'alloy',.039,true);
        line(front,s,oval(.706,.789,.116,.138,18),.024,white,'light',.046,true);
        polygon(front,s,oval(.712,.802,.058,.068,14),white,'lens',.063);
        polygon(front,s,oval(.733,.291,.067,.081,14),0xfaf6de,'lens',.045);break;
      }
      case 'frost':case 'pulse':
        polygon(front,s,path(.387,.876,.743,.945,.943,.934,.888,.674,.458,.633,.401,.697),dark,'trim',.043);
        for(const x of [.54,.716]){
          polygon(front,s,oval(x,.788,.079,.099,16),0x787f8c,'alloy',.063);
          polygon(front,s,oval(x,.788,.05,.063,14),white,'light',.082);
        }
        line(front,s,path(.432,.833,.748,.882,.902,.883),.017,white,'light',.068);
        if(id==='frost')line(front,s,oval(.742,.312,.096,.113,16),.021,metal,'alloy',.041,true);
        else line(front,s,path(.889,.901,.862,.733),.023,0xffb326,'light',.067);break;
      case 'onyx':
        polygon(front,s,path(.559,.789,.65,.943,.953,.926,.928,.685,.648,.702),dark,'trim',.04);
        for(let j=0;j<3;j++)line(front,s,path(.627+j*.054,.748,.68+j*.054,.887),.019,white,'light',.073);
        line(front,s,path(.748,.779,.826,.757,.919,.88),.03,white,'light',.073);
        break;
      case 'titan':
        polygon(front,s,rect(.747,.789,.197,.108),dark,'trim',.031);
        line(front,s,path(.56,.756,.63,.72,.89,.724,.93,.839,.599,.849),.024,white,'light',.059);
        polygon(front,s,oval(.733,.798,.06,.046,12),metal,'lens',.056);break;
      case 'nomad':
        polygon(front,s,oval(.771,.744,.162,.199,16,.336),dark,'trim',.043);
        line(front,s,path(.623,.902,.873,.902,.905,.85,.905,.61,.744,.608),.032,white,'light',.07);
        for(const y of [.71,.801])polygon(front,s,rect(.745,y,.09,.029),0xcccfd4,'lens',.078);
        break;
      case 'mirage':
        lamp(path(.429,.052,.729,.09,.937,.172,.923,.435,.736,.337));
        drl(.468,.091,.751,.131,.879,.183);
        for(const x of [.676,.818])polygon(hood,s,oval(x,.186+(x-.685)*.448,.049,.062,14),white,'light',.06);break;
      case 'specter':
        line(hood,s,path(.422,.201,.826,.205,.823,.443,.453,.423),.008,0x313025,'trim',.014,true);
        polygon(front,s,rect(.691,.62,.174,.068),dark);
        polygon(front,s,rect(.653,.617,.115,.039),white,'light',.052);
        polygon(front,s,rect(.808,.617,.042,.039),0xffaf27,'light',.053);
        line(front,s,path(0,.494,.719,.491,.988,.52),.016,metal,'alloy');break;
      case 'sable':
        for(const [x,r] of [[.795,.125],[.548,.074]]){
          line(front,s,oval(x,.736,r,r*1.37,20),.023,metal,'alloy',.054,true);
          polygon(front,s,oval(x,.736,r*.76,r*1.08,16),0xfff4de,'light',.061);
        }break;
      case 'aurora':
        lamp(oval(.746,.372,.111,.286,22).map(([x,y])=>[x+.154*(y-.374),y]));
        for(const t of [.211,.384,.528]){
          const x=.74+.154*(t-.374);
          line(hood,s,oval(x,t,.049,.054,12),.016,white,'light',.058,true);
        }break;
      case 'comet':
        lamp(path(.544,.106,.798,.129,.926,.291,.913,.547,.784,.518,.638,.395));
        drl(.561,.13,.803,.192,.902,.323,.892,.475);
        for(let j=0;j<3;j++)drl(.706+j*.04,.222+.081*j,.812+j*.02,.261+.081*j);
        break;
      case 'matiz':
        dot(.729,.163,.156,.142);
        polygon(hood,s,oval(.73,.164,.105,.102,16),0xd4e0df,'lens',.082);
        break;
      case 'gt3':case 'a110':
        dot(id==='a110'?.758:.749,id==='gt3'?.346:.27,id==='gt3'?.139:.125,id==='gt3'?.215:.156);
        if(id==='a110')dot(.405,.181,.096,.119);
        if(id==='gt3'){
          for(const x of [.701,.791])for(const t of [.271,.409])
            polygon(hood,s,oval(x,t,.019,.026,7),white,'light',.063);
        }
        break;
      case 'mx5':{
        // Retracted headlamps. The shut line tracks the curved bonnet, and
        // the separate marker/indicator sits flush in the nose.
        const cover=path(.502,.176,.79,.184,.808,.225,.775,.487,.747,.508,.482,.492,.468,.457,.48,.203);
        line(hood,s,cover,.006,0x4d402d,'trim',.012,true);
        line(hood,s,path(.481,.486,.505,.712,.553,1.044,.626,1.356),.005,0x665032,'trim',.011);
        const marker=oval(.714,.802,.184,.102,20,.79);
        polygon(front,s,marker,dark,'trim',.018);
        polygon(front,s,oval(.714,.803,.167,.078,18,.79),0xb6bbc2,'alloy',.031);
        polygon(front,s,oval(.681,.808,.103,.046,16,.7),0xfff6d6,'light',.049);
        polygon(front,s,oval(.826,.808,.042,.055,12),0xff9d21,'light',.052);
        break;
      }
      case 'challenger':
        for(const x of [.612,.837]){
          const ring=oval(x,.727,.102,.14,18);
          polygon(front,s,ring,dark,'trim',.041);
          line(front,s,ring,.025,white,'light',.061,true);
        }break;
      case 'chiron':{
        // Four small LED modules share a low, continuous inset lens, which
        // follows the rounded front crown rather than sitting above it.
        const shell=path(.342,.065,.474,.046,.742,.068,.897,.145,.906,.239,.817,.257,.406,.171,.342,.112);
        polygon(hood,s,shell,0x111924,'trim',.014);
        polygon(front,s,path(.351,.79,.409,.936,.797,.967,.901,.913,.879,.785,.548,.758),0x10151e,'trim',.014);
        for(let i=0;i<4;i++){
          const x=.419+i*.111,h=.094+i*.019;
          // Slim flush tiles, not raised rectangular lamp blocks.
          const bulb=path(x-.034,h-.025,x+.027,h-.026,x+.037,h+.022,x-.026,h+.026);
          polygon(hood,s,bulb,white,'light',.026);
          polygon(front,s,rect(x,.871+i*.019,.028,.038),0xd5eaff,'light',.027);
        }
        break;
      }
      case 'bolide':{
        // Signature X LEDs are thin ribbons conforming to the actual curved
        // bonnet, instead of cylindrical rails standing above the body.
        // A dark low-profile recess underneath each arm integrates it into
        // the surrounding carbon fender; both diagonals share a true centre.
        const cross=[[[.465,.401],[.679,.253],[.905,.077]],[[.479,.105],[.679,.253],[.845,.515]]];
        function inset(points,width,color,key,offset){
          let prev;
          for(let leg=0;leg<points.length-1;leg++){
            const a=points[leg],b=points[leg+1],dx=b[0]-a[0],dy=b[1]-a[1];
            const length=Math.hypot(dx,dy)||1,steps=max(4,Math.ceil(length/(hi?.033:med?.048:.075)));
            for(let i=leg?1:0;i<=steps;i++){
              const f=i/steps,x=a[0]+dx*f,y=a[1]+dy*f,
                edge=(leg===0&&i===0||leg===points.length-2&&i===steps)?.78:1,
                ox=-dy/length*width*.5*edge,oy=dx/length*width*.5*edge;
              const row=[top(s*(x-ox),y-L-oy,offset),top(s*(x+ox),y-L+oy,offset)];
              if(prev)join(prev,row,color,key);prev=row
            }
          }
        }
        for(const arm of cross)inset(arm,.046,0x0b1119,'trim',.011);
        for(const arm of cross)inset(arm,.017,white,'light',.015);
        break;
      }
      case 'revuelto':
        lamp(path(.471,.081,.737,.216,.923,.71,.871,.316,.971,.063));
        drl(.469,.07,.738,.224,.895,.694);drl(.738,.224,.974,.048);
        line(front,s,path(.968,.849,.933,.594,.944,.135),.032,white,'light');break;
      case 'huracan':case 'aventador':{
        const end=id==='huracan'?.53:.63;
        lamp(path(.479,.084,.889,.253,.935,end,.747,end-.137));
        drl(.537,.136,.758,.281,.896,end-.018);drl(.758,.281,.871,.277);
        if(id==='huracan')drl(.691,.262,.734,.382,.835,.467);break;
      }
      case '720s':case 'p1':
        lamp(path(.468,.082,.711,.095,.914,.182,.922,.453,.791,.692,.63,.445));
        drl(.48,.097,.729,.133,.918,.256,.894,.421,.822,.486);drl(.64,.242,.791,.308);break;
      case 'laferrari':case 'c8':case 'r35':case 'viper':{
        const d=id==='laferrari'?.868:id==='viper'?.41:.636;
        lamp(path(.464,.101,.766,.106,.917,.354,.891,d,.738,d*.767));
        drl(.496,.123,.741,.179,.863,.328,.875,d-.054);
        if(id==='laferrari')for(let j=0;j<6;j++)drl(.771,.384+j*.061,.843,.406+j*.061);
        else drl(.631,.21,.767,.292);
        break;
      }
      case 'sf90':case 'jesko':case 'amg':
        lamp(path(.404,.112,.811,.118,.934,.296,.844,.498,.646,.338));
        drl(.431,.128,.796,.17,.889,.227,.854,.387);
        if(id==='sf90')drl(.68,.301,.84,.338);
        if(id==='jesko')drl(.711,.258,.827,.304);
        if(id==='amg')drl(.536,.198,.764,.283,.822,.394);break;
      // One lens per side. Join strips across the rolled leading edge,
      // keeping the signature and the projectors on the forward face.
      case 'cobalt':case 'civic':case 'golf':case 'yaris':case 'mustang':
      case 'm4':case 'm5':case 'rs6':case 'r8':{
        const bmw=is('m4','m5'),audi=is('r8','rs6'),cobalt=id==='cobalt',slim=id==='civic';
        const inner=bmw?.374:audi?.482:slim?.34:cobalt?.478:.505;
        const depth=cobalt?.373:id==='yaris'?.307:slim?.188:bmw?.191:.222;
        const base=cobalt?.616:slim?.795:bmw?.693:.728;
        const edge=[0,.09,.23,.39,.6,.79,.91,1],rim=0x131d2c;
        const lower=edge.map(t=>inner+.028+(.909-inner-.028)*t);
        const xs=edge.map(t=>inner+(.952-inner)*t);
        const contour=(x,i)=>base+.142*edge[i]**3+(i===0?.06:0);
        const bottom=lower.map((x,i)=>front(s*x,contour(x,i),.032));
        const mid=xs.map((x,i)=>front(s*x,(contour(x,i)+1)*.5,.032));
        const upper=xs.map(x=>front(s*x,.978,.031));
        const deck=xs.map(x=>hood(s*x,0,.031));
        const back=xs.map((x,i)=>hood(s*x,depth*(.036+.956*edge[i]**1.5)*(i===7?.783:1),.03));
        for(const [a,b] of [[bottom,mid],[mid,upper],[upper,deck],[deck,back]])join(a,b,rim,'trim');
        const beam=(...p)=>line(front,s,path(...p),.018,white,'light',.067);
        const projector=(x,y,r)=>{
          if(med)polygon(front,s,oval(x,y,r,r*1.196,12),0x6f859d,'alloy',.052);
          polygon(front,s,oval(x,y,r*.67,r*.804,10),0xd3e8ff,'light',.069);
        };
        if(bmw){
          for(const x of [.481,.694]){
            projector(x+.034,.843,.052);
            if(id==='m4')beam(x-.044,.827,x-.007,.753,x+.078,.751,x+.111,.806);
            else beam(x-.05,.829,x-.008,.762,x+.099,.776,x+.134,.866);
          }
          beam(.411,.898,.697,.92,.881,.964);
        }else if(audi){
          projector(.727,.858,.049);
          if(id==='rs6'){
            beam(.536,.845,.629,.945,.887,.96);
            for(let i=0;i<4;i++)beam(.576+i*.065,.777,.598+i*.065,.831);
          }else beam(.535,.809,.727,.788,.902,.931,.815,.906);
        }else if(id==='mustang'){
          projector(.793,.875,.056);
          for(let i=0;i<3;i++)beam(.552+i*.054,.791,.588+i*.054,.924);
        }else if(slim){
          beam(.378,.904,.613,.89,.904,.97);
          for(let i=0;i<5;i++)projector(.485+i*.077,.846+i*.006,.022);
        }else if(id==='golf'){
          projector(.704,.864,.063);
          beam(.57,.887,.603,.774,.774,.793,.833,.918);
          line(front,s,path(.517,.9,.795,.947,.91,.952),.016,accent,'coat',.059);
        }else{
          projector(.674,.828,cobalt?.113:.069);
          beam(.554,.898,.723,.911,.903,.961);
          if(cobalt)polygon(front,s,oval(.838,.826,.039,.055,10),0xffaf39,'light',.057);
          else beam(.574,.818,.651,.767,.807,.805);
        }
        if(hi)rail(back,.009,0x48535b,'alloy',4);
        break;
      }
      case 'supra':for(const [x,z,r] of [[.514,.18,.081],[.698,.241,.089],[.852,.295,.057]])dot(x,z,r,r*1.38);break;
      case 'r34':
        polygon(front,s,path(.444,.913,.886,.943,.964,.914,.942,.681,.481,.676),dark,'trim',.039);
        for(const x of [.581,.755]){
          polygon(front,s,oval(x,.792,.074,.089,14),0x677080,'alloy',.053);
          polygon(front,s,oval(x,.785,.047,.054,14),white,'light',.072);
        }
        line(front,s,path(.492,.884,.831,.89,.925,.871),.016,white,'light',.075);
        polygon(front,s,oval(.741,.545,.068,.054,14,.65),0xff9726,'light',.045);break;

    }
  }
}
