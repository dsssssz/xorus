// Synthetic, loopback-only browser regression. Build first. No remote URL or account input.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createRequire} from "node:module";
import {createInterface} from "node:readline";
import {mkdir} from "node:fs/promises";
const {chromium}=createRequire(import.meta.url)("playwright");
const stand=spawn("bun",["scripts/dev-market.ts"],{
  env:{PATH:process.env.PATH,XORUS_E2E:"1"},stdio:["ignore","pipe","inherit"]
});
const failures=[];
let browser,p,origin;
const button=(name)=>p.getByRole("button",{name,exact:true}).first();
const goal=()=>p.locator(".goal-path");
const shot=name=>p.screenshot({path:".wbuild/"+name+".png",animations:"disabled"});
const entry=mode=>p.locator("[data-goal="+mode+"]");
const primary=async()=>{
  const submit=goal().locator(".goal-primary");
  await active();
  await submit.evaluate(el=>el.scrollIntoView({block:"center"}));
  await submit.click();
};
const links=()=>goal().locator(".goal-list a");
const active=async()=>{
  await goal().evaluate(async el=>{await Promise.allSettled(el.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished))});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(await goal().locator("button, a, select, input, textarea").evaluateAll(nodes=>nodes.filter(n=>{
    const b=n.getBoundingClientRect();
    return b.width<44 || b.height<43.99 || b.x<0 || b.right>innerWidth;
  }).map(n=>n.outerHTML.slice(0,100))),[]);
};
async function open(width){
  p=await browser.newPage({viewport:{width,height:width===320?660:844},serviceWorkers:"block",
    reducedMotion:width===375?"reduce":"no-preference",hasTouch:width<768,isMobile:width<768});
  p.setDefaultTimeout(7500);
  await p.context().routeWebSocket("**/*",ws=>ws.close());
  await p.context().route("**/*",route=>{
    const r=route.request(),u=new URL(r.url());
    if(u.origin!==origin)return route.abort();
    if(/^\/api\/(ai|wallet|payments)\//.test(u.pathname) ||
       (r.method()!=="GET" && /^\/api\/(tasks|services|service-orders|deals)(\/|$)/.test(u.pathname))){
      failures.push(u.pathname);
      return route.abort();
    }
    return route.continue();
  });
  p.on("pageerror",e=>failures.push(e.message));
  p.on("dialog",async d=>{
    if(!d.message().startsWith("Перейти в режим"))failures.push(d.message());
    await d.accept();
  });
  await p.goto(origin);
  await p.locator("article.uw-card").nth(1).waitFor();
  await p.evaluate(()=>document.fonts.ready);
  await active();
  await shot("after-"+width);
}
async function terms(cat,price,days){
  await goal().locator("select").selectOption(cat);
  await goal().locator("input[type=number]").first().fill(price);
  await goal().locator("input[type=number]").last().fill(days);
}
async function hire(){
  await entry("hire").click();
  await goal().locator('input:not([type=number])').fill("Сделать афишу подкаста");
  await terms("Превью и дизайн","2500","4");
  await goal().locator("textarea").first().fill("Две версии афиши в JPG");
  await goal().locator("textarea").last().fill("Размер 1500 × 1500, текст читается на телефоне");
  await active();
  await primary();
  await goal().locator(".goal-list button").first().waitFor();
  await active();
}
async function login(user,password){
  await button("Войти по логину").click();
  await p.locator("[autocomplete=username]").fill(user);
  await p.locator("[autocomplete=current-password]").fill(password);
  await p.getByRole("button",{name:"Войти",exact:true}).last().click();
  await button("Уведомления").waitFor();
}
async function earn(){
  await entry("earn").click();
  await terms("ТГ-боты","1700","3");
  await active();
  await primary();
  await links().first().waitFor();
  await active();
  const hrefs=await links().evaluateAll(a=>a.map(x=>x.getAttribute("href")));
  assert.ok(hrefs.length<=3 && hrefs.length>0);
  assert.equal(hrefs.length,new Set(hrefs).size);
  assert.ok(hrefs.every(s=>/^#\/task\/\d+$/.test(s)));
  const title=await links().first().locator("strong").innerText();
  const response=await (await p.request.get(origin+"/api/public/tasks/"+hrefs[0].split("/").pop())).json();
  assert.equal(response.task.title,title);
  assert.equal(response.task.cat,"ТГ-боты");
  assert.ok(response.task.price>=1700 && response.task.days<=3);
}
async function matrix(width){
  await open(width);
  assert.equal(await entry("earn").count(),1);
  assert.equal(await p.locator(".uw-card[data-service]").count()>0,true);
  await earn();
  await shot("matches-"+width);
  const title=await links().first().locator("strong").innerText();
  await links().first().click();
  await p.getByRole("dialog",{name:"Задача"}).getByText(title,{exact:true}).first().waitFor();
  await p.goBack();
  await links().first().waitFor();
  await hire();
  await shot("draft-"+width);
  await p.reload();
  await goal().getByText("Две версии афиши в JPG",{exact:false}).first().waitFor();
  await button("Изменить").click();
  assert.match(await goal().locator("textarea").last().inputValue(),/1500/);
  await p.keyboard.press("Escape");
  await goal().locator("form").waitFor({state:"detached"});
  await p.waitForFunction(()=>document.activeElement?.dataset.goal==="hire");
  await p.keyboard.press("Enter");
  await goal().locator("form").waitFor();
  await p.context().close();
  console.log("PASS guest, mixed feed, touch sizes, task ID, back, draft, reload, keyboard",width);
}
async function exercise(){
  await open(390);
  await p.route("**/api/public/task-feed?*sort=fast",r=>r.abort(),{times:1});
  await entry("earn").tap();
  await terms("ТГ-боты","1700","3");
  await primary();
  const retry=button("Повторить поиск");
  await retry.waitFor();
  let resume;
  const gate=new Promise(resolve=>{resume=resolve});
  const slow=p.waitForRequest("**/api/public/task-feed?*sort=fast");
  await p.route("**/api/public/task-feed?*sort=fast",async r=>{await gate;await r.continue()},{times:1});
  await retry.click();
  await slow;
  await goal().getByText("Ищем задачи…").waitFor();
  await hire();
  resume();
  const service=goal().locator(".goal-list button").first();
  const title=await service.locator("strong").innerText();
  await service.click();
  await p.getByRole("dialog").getByText(title,{exact:true}).first().waitFor();
  await p.goBack();
  await goal().locator(".goal-brief").waitFor();
  await primary();
  await login("alex_pro","XorusUser#2026");
  const editor=p.locator(".live-composer");
  await editor.waitFor();
  assert.match(p.url(),/#\/new\/goal$/);
  assert.equal(await editor.getByPlaceholder("Обложка для подкаста").inputValue(),"Сделать афишу подкаста");
  const desc=editor.getByPlaceholder("Требования, результат и формат сдачи");
  assert.match(await desc.inputValue(),/Две версии.*\n\n.*1500/);
  await desc.fill("Тестовое изменение черновика");
  await p.reload();
  assert.equal(await desc.inputValue(),"Тестовое изменение черновика");
  await p.goBack();
  await goal().locator(".goal-brief").waitFor();
  await button("Создать объявление").click();
  await button("Разместить задачу").click();
  assert.equal(await editor.getByPlaceholder("Обложка для подкаста").inputValue(),"");
  await p.context().close();
  console.log("PASS retry, delayed results, switch, real service, guest sign-in, composer, refresh, back");
  await open(375);
  await button("Войти").click();
  await login("pilot_mayak","Pilot-Fixture!42");
  await earn();
  await links().first().click();
  await p.getByPlaceholder("План работы и срок сдачи").waitFor();
  await p.goBack();
  await button("Изменить").click();
  await terms("ТГ-боты","50000","1");
  await primary();
  await button("Черновик услуги").waitFor();
  await shot("empty-375");
  assert.equal(await goal().getByText("Открыть Радар",{exact:false}).getAttribute("href"),"#/radar");
  await goal().locator('a[href="#/radar"]').click();
  await p.locator(".xr-root").waitFor();
  await p.goBack();
  await button("Черновик услуги").click();
  const form=p.getByRole("dialog",{name:"Новая услуга"});
  await form.waitFor();
  assert.equal(await form.locator("select").inputValue(),"ТГ-боты");
  assert.equal(await form.locator("input").last().inputValue(),"1");
  assert.equal(await form.locator("input").nth(1).inputValue(),"50000");
  console.log("PASS signed-in response form, empty, Radar link, prefilled service");
}
const timer=setTimeout(()=>stand.kill(),20000);
try{
  for await(const line of createInterface({input:stand.stdout})){
    if(line.startsWith("Pilot loopback port ")){origin="http://127.0.0.1:"+Number(line.split(" ").pop());break}
  }
  clearTimeout(timer);
  assert(origin);
  await mkdir(".wbuild",{recursive:true});
  browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  for(const width of [320,375,390,430,1366])await matrix(width);
  await exercise();
  assert.deepEqual(failures,[]);
  console.log("PASS no unintended writes, AI or browser exceptions");
}catch(error){
  if(p&&!p.isClosed())await shot("goal-failure").catch(()=>{});
  console.error(failures);
  throw error;
}finally{clearTimeout(timer);stand.kill();await browser?.close()}
