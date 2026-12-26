// Optional reproduction on a machine with Playwright Chromium and Python 3.10+.
// Ephemeral shop. The generated demo administrator code never leaves the local test.
const {chromium} = require("playwright");
const {spawn} = require("node:child_process");
const {once} = require("node:events");
const {createInterface} = require("node:readline");
const path = require("node:path");
const fs = require("node:fs");
const code = [
  "import tempfile,threading,time",
  "from retail.__main__ import build",
  "tmp=tempfile.TemporaryDirectory()",
  "s=build(tmp.name+'/qa.sqlite')",
  "def work():",
  "    while True:",
  "        time.sleep(1)",
  "        s.demo.tick()",
  "threading.Thread(target=work,daemon=True).start()",
  "print(s.origin, s.demo._code,flush=True)",
  "s.serve_forever()"
].join("\n");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const server=spawn(process.env.PYTHON||"python",["-u","-c",code],{cwd:path.resolve(__dirname,"..")});
 try{
   const rl=createInterface({input:server.stdout});
   const [line]=await Promise.race([once(rl,"line"),once(server,"exit").then(()=>{throw Error("Python server ended")})]);
   const [origin,access]=line.split(" ");
   const page=await browser.newPage({viewport:{width:480,height:980}});
   await page.route("**/*",r=>{
     const u=new URL(r.request().url());
     if(u.origin!==origin)return r.abort();
     if(u.pathname==="/qa")return r.fulfill({contentType:"text/html",body:'<iframe src="/index.html"></iframe>'});
     return r.continue();
   });
   await page.goto(origin+"/qa");
   await page.frameLocator("iframe").getByText("PUBG Mobile",{exact:true}).waitFor();
   await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,"retail-mobile.js"),"utf8")});
   const checks=await page.evaluate(async access=>{
     const results=[];
     await retailMobile(document.querySelector("iframe"),access,s=>results.push(s));
     return results;
   },access);
   console.log(checks.join("\n"));
 } finally {
   server.kill();await browser.close();
 }
})().catch(e=>{console.error(e.message);process.exitCode=1});
