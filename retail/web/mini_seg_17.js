nt.addEventListener("click",e=>{
    const target=e.target.closest("[data-mini]");
    if(!target||target.disabled)return;
    e.preventDefault();
    const raw=target.getAttribute("data-mini")||"";
    const [cmd,arg]=raw.includes(":")?[raw.slice(0,raw.indexOf(":")),raw.slice(raw.indexOf(":")+1)]:[raw,""];
    const id=arg;
    run(async()=>{
      busy=true;try{
        if(cmd==="close"){modal.close();return}
        if(cmd==="wallet"){await wallet(Number(id||0));return}
        if(cmd==="practice"){await practice(arg==="admin"?"admin":"buyer");return}
        if(cmd==="practice-admin"){await practice("admin");return}
        if(cmd==="practice-submit"){await depositApi("/submit",{id:arg});await practice("buyer",t("Подано на проверку.","Tekshiruvga yuborildi."));return}
        if(cmd===