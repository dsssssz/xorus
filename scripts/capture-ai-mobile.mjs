// Run with Node after bun run build. Uses only the isolated dev stand.
import {chromium} from "playwright";
import {spawn} from "node:child_process";
import {mkdir} from "node:fs/promises";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
const dir="/workspace/xorus/v1-shots/mobile-v11-ai-60fps";
const port=3541, base="http://127.0.0.1:"+port;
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
  await page.goto(base+"/",{waitUntil:"networkidle"});
  await el(".tcard").waitFor();
  await el(".ai-launch").waitFor();
  await shot("01-feed-ai-btn");
  await el(".ai-launch").tap();
  const query=el(".ai-bar textarea");
  await query.fill("Нужен исполнитель для ТГ-бота на Python до 5000 ₽");
  let release;
  const gate=new Promise(done=>release=done);
  await page.route("**/api/ai/consult",async route=>{
    const response=await route.fetch();
    await gate;
    await route.fulfill({response});
  },{times:1});
  await el(".ai-bar button").tap();
  await el(".ai-thinking .ai-chips span").waitFor();
  await shot("02-ai-consultant-thinking");
  release();
  await el(".ai-track article").waitFor();
  assert(await page.locator(".ai-track article").count()>=3);
  await shot("03-ai-consultant-results");
  await el(".ai-track button").tap();
  await el(".sheet-behind").waitFor();
  await shot("05-stacking-sheets");
  await page.keyboard.press("Escape");
  await delay(480);
  await query.fill("Напиши код бота на Python");
  await el(".ai-bar button").tap();
  await page.getByText(/^Помогаю только/).waitFor();
  await shot("04-ai-consultant-refusal");
  await page.keyboard.press("Escape");
  await delay(500);
  const plus=await el(".tabbar .plus").boundingBox();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:plus.x+22,y:plus.y+22}]});
  await delay(460);
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await el(".ai-quick button").waitFor();
  await shot("06-quick-menu-blur");
  await page.keyboard.press("Escape");
  await delay(500);
  await el(".tcard .ttitle").tap();
  await el(".task-sheet.on").waitFor();
  await delay(550);
  await page.goBack();
  await el(".task-sheet.on").waitFor({state:"hidden"});
  await page.goto(base+"/#/profile");
  await el(".wallet-stack").tap();
  await el(".finance .number-flip").waitFor();
  await shot("07-card-number-flip",1150);
  assert.deepEqual(errors,[]);
}finally{
  await browser?.close();
  server.kill();
}
