// bun run scripts/desktop-polish-qa.ts after bun run build. No listening socket.
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import {marketRequest} from "./dev-market";

const origin="http://localhost";
const output=process.env.QA_OUTPUT || "/workspace/tmp/desktop-polish-qa";
const errors={console:[] as string[],page:[] as string[],network:[] as string[]};
const screens=[
  ["01-feed-desktop","/",".feed",".tcard"],
  ["02-services-desktop","/services",".feed",".tcard.service"],
  ["03-sites-desktop","/sites",".site-hub",".site-mock"],
  ["04-radar-desktop","/radar",".xr-root",".xr-root .s5-empty"],
  ["05-ai-chat-desktop","/",".ai-viewport",".ai-input input"],
  ["06-feed-mobile","/",".feed",".tcard"],
  ["07-sites-mobile","/sites",".site-hub",".site-mock"]
];
const metrics=[];
for(const path of ["public/tasks","public/task-feed","public/services?summary=1"]){
  const res=await marketRequest(new Request(origin+"/api/"+path));
  const data=await res.json();
  const count=(data.tasks??data.services)?.length;
  console.log(path,res.status,count);
  if(!res.ok||!count)throw Error("Missing fixtures: "+path);
}
const browser=await chromium.launch();
try {
  await mkdir(output,{recursive:true});
  for(const [name,path,container,ready] of screens){
    const viewport=name.endsWith("mobile")?{width:390,height:844}:{width:1440,height:900};
    const page=await browser.newPage({viewport,serviceWorkers:"block",reducedMotion:"reduce"});
    page.on("console",m=>{if(m.type()==="error")errors.console.push(name+" "+m.text())});
    page.on("pageerror",e=>errors.page.push(name+" "+e.message));
    page.on("response",r=>{if(r.status()>=400)errors.network.push(name+" "+r.status()+" "+r.url())});
    page.on("requestfailed",r=>errors.network.push(name+" "+r.url()+" "+r.failure()?.errorText));
    await page.route("**/*",async route=>{
      const req=route.request();
      if(new URL(req.url()).origin!==origin)return route.abort();
      const response=await marketRequest(new Request(req.url(),{
        method:req.method(),headers:req.headers(),body:req.postDataBuffer()??undefined
      }));
      await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
    });
    await page.goto(origin+"/?api="+encodeURIComponent(origin)+"#"+path,{waitUntil:"networkidle"});
    await page.addStyleTag({content:".demo-label{display:none!important}"});
    if(name.includes("ai-chat")){
      await page.getByLabel("ИИ-компаньон XORUS",{exact:true}).click();
      await page.getByLabel("Клавиатура",{exact:true}).click();
    }
    await page.locator(ready).first().waitFor({state:"visible"});
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    const metric=await page.locator(container).evaluate(el=>({
      left:el.getBoundingClientRect().left,scrollWidth:document.documentElement.scrollWidth,innerWidth
    }));
    metrics.push({name,...metric});
    console.log(name,metric);
    await page.screenshot({path:output+"/"+name+".png",animations:"disabled"});
    await page.close();
  }
  console.log(errors);
  await Bun.write(output+"/report.json",JSON.stringify({metrics,errors},null,2));
  if(Object.values(errors).some(a=>a.length)||metrics.some(m=>m.scrollWidth>m.innerWidth)||
    metrics.slice(0,4).some(m=>m.left!==metrics[0].left))throw Error("Visual QA failed");
} finally {
  await browser.close();
}
