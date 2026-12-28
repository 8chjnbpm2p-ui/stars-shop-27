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
  const low=is('bolide','revuelto','aventador','chiron','p1','jesko','huracan','720s');
  const bridge=is('r35','mustang','yaris','challenger','r8','civic','rs6','c8','sf90','viper','golf','amg');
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
  if(id==='bolide')for(const y of [.562,.776])for(const s of [-1,1])tube(s,.097,y,.079,.09,12);
  if(!low&&!is('p1','sf90','laferrari','gt3','c8','r8','viper')){
    const y=is('civic','r34','r35','mustang','challenger','yaris','amg','rs6')?.352:.457;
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
    if(E==='high')tube(s,is('sf90','720s')?.255:.441,.599,.089,.108);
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
    if(!low&&!is('laferrari','r8','sf90','viper','c8','r34','mx5','gt3')){
      const corner=path(.23,.404,.563,.445,.823,.453,.973,.536);
      line(rear,s,corner,.013,0x46434a,'trim',.015);
      if(med)line(rear,s,path(.213,.421,.65,.468,.915,.499),.014,paint,'coat',.018);
    }
    if(med&&!low&&!is('mx5','gt3'))line(rear,s,path(.687,.324,.883,.361),.022,lens,'trim',.044);
  }


  // Grille openings and front projectors use different panels for deep
  // vertical noses, flush headlights, running strips and pop-up housings.
  if(is('chiron','bolide')){
    const w=id==='bolide'?.198:.228;
    const arch=path(-w*.69,.136,-w,.49,-w*.929,.746,-w*.7,.89,-w*.348,.966,0,.99,w*.348,.966,w*.7,.89,w*.929,.746,w,.49,w*.69,.136);
    polygon(front,1,arch,voidColor);
    line(front,1,arch,.031,id==='chiron'?metal:paint,'alloy',.047,true);
    if(hi)for(let j=-3;j<=3;j++)line(front,1,path(j*.04,.179,j*.04,.846),.008,0x343843);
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
  }else if(is('r35','yaris'))grille(front,0,.427,.556,.322,.266,0x282b34);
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
    if(is('cobalt','civic','golf','r8','rs6','mustang','m4','m5','r35','yaris')){
      const tall=is('cobalt','matiz','yaris');
      const outer=tall?.958:.943,inner=is('civic','golf','m5','m4','r8','rs6')?.394:.534;
      const row=path(inner,.979,outer,.982,outer-.025,tall?.651:.692,inner+.111,tall?.671:.749);
      polygon(front,s,row,dark,'trim',.041);
      for(let j=0;j<(id==='matiz'?1:2);j++){
        const x=inner+(outer-inner)*(.36+j*.355);
        line(front,s,oval(x,.813,.059,.077,12),.015,white,'light',.061,true);
      }
      line(front,s,path(inner+.039,.886,outer-.085,.912,outer-.018,.861),.019,white,'light',.069);
    }
    if(is('cobalt','civic','golf','r8','rs6','mustang','m4','m5','r35','yaris')){
      // Fold the lamp housing around the leading edge so it meets the grille.
      const inner=is('m5','m4','r8','rs6','civic')?.39:.54;
      const row=[inner,inner+.116,.776,.911];
      const a=row.map(x=>front(x*s,.938,.037));
      const b=row.map(x=>hood(x*s,0,.037));
      const c=row.map(x=>hood(x*s,.128,.032));
      join(a,b,dark,'trim');join(b,c,dark,'trim');
    }
    if(id!=='mx5'){
      const vent=id==='gt3'?path(.496,.046,.512,.462,.939,.528,.975,.064):low?path(.296,.091,.459,.631,.971,.801,.826,.104):path(.566,.131,.621,.432,.918,.463,.946,.125);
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
      case 'matiz':case 'gt3':case 'a110':
        dot(id==='a110'?.758:.749,id==='gt3'?.346:.27,id==='gt3'?.139:id==='matiz'?.136:.125,id==='gt3'?.215:.156);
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
      case 'chiron':
        lamp(path(.32,.096,.74,.107,.933,.213,.833,.314,.348,.22));
        for(let i=0;i<4;i++){
          const x=.385+i*.126,h=.14+i*.022;
          polygon(hood,s,rect(x,h,.046,.044),white,'light',.052);
        }break;
      case 'bolide':
        lamp(path(.391,.29,.536,.242,.951,.069,.814,.591,.639,.467));
        drl(.393,.403,.684,.24,.913,.068);drl(.492,.118,.682,.247,.855,.558);break;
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
      case 'm4':case 'm5':case 'rs6':case 'r8':
        lamp(path(.343,.065,.761,.051,.948,.195,.881,.366,.691,.264,.451,.18));
        if(is('m4','m5')){
          for(const x of [.47,.683])drl(x,.133,x+.048,.107,x+.171,.136,x+.188,.212);
          drl(.43,.158,.719,.242,.861,.315);
        }else{
          drl(.439,.116,.691,.091,.886,.177,.925,.256);
          for(let j=0;j<4;j++)drl(.618+j*.061,.164,.651+j*.061,.228);
        }break;
      case 'supra':for(const [x,z,r] of [[.514,.18,.081],[.698,.241,.089],[.852,.295,.057]])dot(x,z,r,r*1.38);break;
      case 'r34':
        polygon(front,s,path(.444,.913,.886,.943,.964,.914,.942,.681,.481,.676),dark,'trim',.039);
        for(const x of [.581,.755]){
          polygon(front,s,oval(x,.792,.074,.089,14),0x677080,'alloy',.053);
          polygon(front,s,oval(x,.785,.047,.054,14),white,'light',.072);
        }
        line(front,s,path(.492,.884,.831,.89,.925,.871),.016,white,'light',.075);
        polygon(front,s,oval(.741,.545,.068,.054,14,.65),0xff9726,'light',.045);break;
      case 'mustang':
        lamp(path(.49,.08,.759,.062,.957,.241,.818,.345,.582,.208));
        for(let j=0;j<3;j++)drl(.531+j*.066,.11,.607+j*.067,.202);
        drl(.76,.146,.894,.231);break;
      default:{
        const a=id==='cobalt'?.538:id==='civic'?.311:.414;
        lamp(path(a,.062,.861,.028,.943,.238,.86,id==='cobalt'?.567:.396,.55,.236));
        drl(a+.024,.092,.747,.123,.891,.218,.866,.292);
        drl(.556,.147,.743,.21);
        if(id==='civic')for(let j=0;j<4;j++)drl(.557+j*.074,.143,.602+j*.072,.218);
      }
    }
  }
}
