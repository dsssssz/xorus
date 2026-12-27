// Run with Node after bun run build. Uses only the isolated dev stand.
import {chromium} from "playwright";
import {spawn} from "node:child_process";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
const dir=process.env.SHOTS_DIR||"/workspace/xorus/v1-shots/mobile-v12-dot-companion";
const port=3549, base="http://127.0.0.1:"+port;
const server=spawn("bun",["scripts/dev-market.ts"],{env:{...process.env,DEMO_PORT:String(port)},stdio:"ignore"});
let browser;
try{
  for(let i=0;i<60;i++){
    assert.equal(server.exitCode,null,"dev stand exited");
    if(await fetch(base).then(r=>r.ok,()=>false))break;
    await delay(150);
  }
  browser=await chromium.launch();
  await mkdir(dir,{recursive:true});
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
  const errors=[];
  page.on("pageerror",err=>errors.push(err.message));
  page.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
  page.on("response",r=>{if(r.status()>=400)errors.push(r.status()+" "+new URL(r.url()).pathname)});
  const login=await page.request.post(base+"/api/auth/demo",{data:{role:"teen14"}});
  assert(login.ok());
  await page.addInitScript(token=>sessionStorage.setItem("xorus-localonly",token),(await login.json()).token);
  const el=s=>page.locator(s).first();
  const shot=async(name,ms=650)=>{
    await delay(ms);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" overflow");
    assert.deepEqual(errors,[]);
    await page.screenshot({path:dir+"/"+name+"-390.png"});
    console.log(name,"OK");
  };
  await page.route("**/*",route=>route.request().url().startsWith(base+"/")?route.continue():route.abort());
  page.setDefaultTimeout(4500);
  await page.goto(base+"/",{waitUntil:"networkidle"});
  await el(".tcard").waitFor();
  async function checkBadge(){
    await delay(700);
    const overlaps=await page.evaluate(()=>{
      const b=document.querySelector(".ai-float").getBoundingClientRect();
      return Array.from(document.querySelectorAll(".tabbar,.plus,.route-view button,.route-view a")).filter(n=>{
        const r=n.getBoundingClientRect();
        return r.width&&r.height&&r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top;
      }).map(n=>n.className);
    });
    assert.deepEqual(overlaps,[]);
  }
  await checkBadge();
  await shot("01-feed-dot-companion");
  await el(".ai-float").tap();
  await el(".ai-studio [data-sphere-state=idle]").waitFor();
  await shot("02-companion-idle");
  await page.getByText("Лучшие под меня",{exact:true}).tap();
  await el(".ai-track").waitFor();
  await shot("03-companion-matches");
  let release;
  const gate=new Promise(done=>release=done);
  await page.route(base+"/api/ai/consult",async route=>{
    const response=await route.fetch({maxRedirects:0});
    await gate;
    await route.fulfill({response});
  },{times:1});
  await el('.ai-controls [aria-label="Клавиатура"]').tap();
  await el(".ai-input input").fill("Как работает резерв?");
  await el(".ai-input button").tap();
  await el("[data-sphere-state=analyzing]").waitFor();
  await shot("04-companion-analyzing");
  release();
  await el("[data-sphere-state=speaking]").waitFor();
  await el(".ai-controls button:last-child").tap();
  await delay(500);
  await el('.tabbar [href="#/radar"]').tap();
  await checkBadge();
  await page.screenshot({path:"/tmp/radar.png"});
  await el('.tabbar [href="#/profile"]').tap();
  const settingsBtn=page.getByRole("button",{name:"Настройки",exact:true});
  await settingsBtn.scrollIntoViewIfNeeded();
  await settingsBtn.tap();
  await el(".companion-setting").waitFor();
  await shot("05-profile-settings-toggle");
  await el(".companion-setting").tap();
  await page.keyboard.press("Escape");
  await delay(520);
  await el('.tabbar [href="#/"]').tap();
  await el(".tcard").waitFor();
  await page.reload({waitUntil:"networkidle"});
  await el(".tcard").waitFor();
  assert.equal(await page.locator(".ai-float").count(),0);
  await shot("06-companion-off");
}finally{
  await browser?.close();
  server.kill();
}
