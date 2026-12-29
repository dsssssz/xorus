import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createRequire} from "node:module";
import {createInterface} from "node:readline";
import {once} from "node:events";
import {mkdir,writeFile} from "node:fs/promises";
const {chromium}=createRequire(import.meta.url)("playwright");
const dir=process.env.BASELINE?".wbuild/ui-before":".wbuild/ui-after";
await mkdir(dir,{recursive:true});
const stand=spawn("bun",["--no-env-file","scripts/dev-market.ts"],{
  env:{PATH:process.env.PATH,XORUS_E2E:"1",XORUS_E2E_UI:"1",XORUS_STAND_ADMIN_PW:"FixtureOwner#456"},stdio:["ignore","pipe","inherit"]});
const exited=once(stand,"exit");
let origin,browser;
const timer=setTimeout(()=>stand.kill(),20000);
const rows=[],errors=[],requests=[];
const widths=[320,375,390,430,768,1024,1366,1440];
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const click=(p,name)=>button(p,name).first().click();
async function open(width) {
  const p=await browser.newPage({viewport:{width,height:790},hasTouch:width<=430,
    reducedMotion:"reduce",serviceWorkers:"block"});
  p.setDefaultTimeout(10000);
  await p.context().route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin)return route.continue();
    errors.push("external "+url.hostname);
    return route.abort();
  });
  await p.context().routeWebSocket("**/*",ws=>ws.close());
  p.on("pageerror",e=>errors.push("exception "+e.message));
  p.on("console",m=>{if(m.type()==="error"&&!m.text().startsWith("Failed to load resource"))errors.push(m.text().slice(0,150))});
  p.on("response",r=>{if(r.status()>=400)requests.push([r.status(),new URL(r.url()).pathname])});
  await p.goto(origin);
  await p.locator(".uw-card").nth(1).waitFor();
  await p.evaluate(()=>document.fonts.ready);
  return p;
}
async function login(p,admin=false){
  await click(p,"Войти");
  await click(p,"Войти по логину");
  await p.locator("[autocomplete=username]").fill(admin?"owner":"alex_pro");
  await p.locator("[autocomplete=current-password]").fill(admin?"FixtureOwner#456":"XorusUser#2026");
  await button(p,"Войти").last().click();
  await button(p,"Уведомления").first().waitFor();
}
async function audit(p,name,all=true) {
  for(const width of all?widths:[p.viewportSize().width]){
    if(p.viewportSize().width!==width) await p.setViewportSize({width,height:790});
    await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
    const row=await p.evaluate(()=>{
      const scope=document.querySelector("dialog[open],.sheet.on:not([inert]),.drawer.on,.ai-studio")||document;
      const items=[],underNav=[];
      for(const el of scope.querySelectorAll('button,a[href],input,textarea,select,[role=button],[role=switch],[role=tab]')){
        const {width:w,height:h,x,y,right}=el.getBoundingClientRect();
        if(!w||!h||!el.checkVisibility({visibilityProperty:true})||el.closest('[inert],[aria-hidden=true]'))continue;
        const label=el.getAttribute("aria-label")||el.innerText?.trim()||el.getAttribute("title")||el.placeholder||el.labels?.[0]?.innerText;
        let clipped=false;
        for(let n=el.parentElement;n;n=n.parentElement) {
          if(/auto|scroll|hidden|clip/.test(getComputedStyle(n).overflowX)&&n.scrollWidth>n.clientWidth+1){clipped=true;break}
        }
        const point=document.elementFromPoint(x+w/2,y+h/2);
        if(point&&!el.contains(point)&&point.closest(".ai-float,.tabbar"))underNav.push(el);
        items.push({css:el.className||el.tagName,label:label?.slice(0,48),w:Math.round(w),h:Math.round(h),
          tiny:Math.min(w,h)<23.8,off:!clipped&&(x< -1||right>innerWidth+1),
          overflow:el.scrollWidth>el.clientWidth+2&&el.clientWidth>0&&el.tagName==="BUTTON",
          blocked:!!point && el.matches(".ai-float,.modbar button,.tabbar button,.tabbar a") && scope===document && !el.contains(point),
          covered:!!point&&!el.contains(point)&&!!point.closest(".ai-float,.tabbar"),
          disabled:!!el.disabled,href:el.getAttribute("href")?.split("?")[0]?.slice(0,50)});
      }
      // A fixed dock may cover content during scroll. Verify it can be brought into view.
      const unreachable=[];
      const top=scrollY;
      for(const el of underNav){
        el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
        const box=el.getBoundingClientRect();
        const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
        if(!el.contains(hit))unreachable.push([el.className||el.tagName,hit?.className,box.x,box.y]);
      }
      if(underNav.length)scrollTo({top,behavior:"instant"});
      return {scroll:document.documentElement.scrollWidth,unreachable,items,summary:document.body.innerText.slice(0,70)};
    });
    rows.push({name,width,...row});
    if([320,1366].includes(width))await p.screenshot({path:dir+"/"+name+"-"+width+".png",animations:"disabled"});
  }
  console.log(name,rows.at(-1).summary.replaceAll("\n"," ").slice(0,45),rows.at(-1).items.length);
}
async function route(p,path,name) {
  await p.evaluate(path=>{location.hash=path},path);
  await p.waitForFunction(path=>location.hash==="#"+path,path);
  await p.waitForTimeout(260);
  await audit(p,name);
}
async function exercise(){
  const p=await open(320);
  const modal=p.locator("dialog[open]");
  const waitClosed=()=>modal.waitFor({state:"hidden"});
  const shot=async name=>{
    await p.waitForTimeout(180);
    await audit(p,name,false);
  };
  const cdp=await p.context().newCDPSession(p);
  await cdp.send("Emulation.setSafeAreaInsetsOverride",{insets:{bottom:26,top:12}});
  await p.waitForFunction(()=>document.querySelector(".tabbar").getBoundingClientRect().bottom<=innerHeight-26);
  await shot("safe-area");
  await cdp.send("Emulation.setSafeAreaInsetsOverride",{insets:{}});
  await click(p,"Фильтры");
  await modal.locator(".filter-toggle-label").click();
  await shot("filters");
  await click(modal,"Сбросить");
  await p.keyboard.press("Escape");
  await waitClosed();
  console.log("PASS filter reset and simulated safe area");
  for(const width of [320,1366]){
    await p.setViewportSize({width,height:790});
    const title=p.locator("a.uw-title").first();
    await title.focus();
    await p.keyboard.press("Enter");
    const task=p.getByRole("dialog",{name:"Задача",exact:true});
    await button(task,"Назад").waitFor();
    for(const key of ["Shift+Tab","Tab","Tab","Shift+Tab"]){
      await p.keyboard.press(key);
      assert(await task.evaluate(el=>el.contains(document.activeElement)));
    }
    await p.keyboard.press("Escape");
    await task.waitFor({state:"hidden"});
    assert(await title.evaluate(el=>el===document.activeElement));
    await p.goForward();
    await task.waitFor();
    await p.goBack();
    await task.waitFor({state:"hidden"});
    console.log("PASS task keyboard and history",width);
  }
  await p.setViewportSize({width:320,height:790});
  await p.goto(origin+"#/radar");
  await click(p,"Войти в Радар");
  await modal.waitFor();
  await p.keyboard.press("Escape");
  await waitClosed();
  assert(p.url().endsWith("#/radar"));
  await shot("radar-cancel");
  await click(p,"Войти в Радар");
  await click(modal,"Войти по логину");
  const fillLogin=async()=>{
    await p.locator("[autocomplete=username]").fill("alex_pro");
    await p.locator("[autocomplete=current-password]").fill("XorusUser#2026");
  };
  await fillLogin();
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  let starts=0;
  await p.route("**/api/auth/login",async route=>{
    starts++;
    const res=await route.fetch();
    await gate;
    await route.fulfill({response:res});
  },{times:1});
  await button(modal,"Войти").dblclick();
  await button(modal,"Входим…").waitFor();
  assert.equal(starts,1);
  await p.keyboard.press("Escape");
  await waitClosed();
  const late=p.waitForResponse(origin+"/api/auth/login");
  release();await late;
  await p.waitForTimeout(300);
  await click(p,"Войти в Радар");
  await click(modal,"Войти по логину");
  await fillLogin();
  await click(modal,"Войти");
  await button(p,"Уведомления").waitFor();
  assert(p.url().endsWith("#/radar"));
  console.log("PASS cancelled late login and return to Radar");
  const company="Синтетическая мастерская студийного света и компьютерного монтажа в большом городе";
  await p.getByRole("button",{name:/Добавить компанию/}).first().click();
  await p.getByPlaceholder("Detailing Lab 23").fill(company);
  await click(modal,"Отмена");
  await waitClosed();
  await p.getByRole("button",{name:/Добавить компанию/}).first().click();
  await p.getByPlaceholder("Detailing Lab 23").fill(company);
  await p.route("**/api/radar/companies",r=>r.abort(),{times:1});
  await click(modal,"Сохранить в базу");
  await modal.getByRole("alert").waitFor();
  await shot("radar-error");
  assert.equal(await p.getByPlaceholder("Detailing Lab 23").inputValue(),company);
  await click(modal,"Сохранить в базу");
  await button(modal,"Студия превью").waitFor();
  await shot("company");
  await click(modal,"Студия превью");
  await p.locator(".xs-head").waitFor();
  await shot("studio");
  await click(modal,"Поделиться");
  await button(modal,"Создать ссылку").waitFor();
  await p.keyboard.press("Escape");
  await p.keyboard.press("Escape");
  await waitClosed();
  await p.reload();
  await p.getByText(company,{exact:true}).first().waitFor();
  console.log("PASS Radar retry, Studio and reload");
  await p.goto(origin+"#/sites");
  const search=p.getByLabel("Поиск по сайтам");
  await search.waitFor();
  await click(p,"Фильтры");
  await shot("site-filters");
  await click(p,"Фильтры");
  let resend;
  const stale=new Promise(resolve=>{resend=resolve});
  await p.route("**/api/sites?*",async r=>{
    const q=new URL(r.request().url()).searchParams.get("q");
    if(q!=="first")return r.continue();
    await stale;
    return r.fulfill({status:503,json:{error:"temporary"}});
  });
  const older=p.waitForRequest(r=>r.url().includes("q=first"));
  await search.fill("first");await older;
  const newer=p.waitForResponse(r=>r.url().includes("q=second"));
  await search.fill("second");await newer;
  resend();
  await p.waitForTimeout(400);
  assert.equal(await button(p,"Повторить").count(),0);
  await click(p,"К каталогу");
  await p.getByRole("button",{name:/Разместить лот/}).first().click();
  await shot("site-new");
  await click(modal,"Отмена");await waitClosed();
  console.log("PASS latest site search and cancel");
  await p.goto(origin+"#/profile");
  await click(p,"+ Добавить пример");
  const sample=p.getByRole("dialog",{name:"Новый пример в портфолио"});
  const publish=button(sample,"Опубликовать пример");
  await sample.getByLabel("Название работы").fill("Синтетический кадр");
  await sample.locator("input[type=file]").setInputFiles({
    name:"fixture.png",mimeType:"image/png",buffer:Buffer.from("local-only"),
  });
  assert(await publish.isDisabled());
  await sample.getByRole("checkbox").check();
  assert(await publish.isEnabled());
  await click(sample,"Отмена");
  await sample.waitFor({state:"hidden"});
  await click(p,"+ Добавить пример");
  await sample.waitFor();
  await shot("portfolio");
  assert(await publish.isDisabled(),"cancelled file and permission must be cleared");
  assert(!await sample.getByRole("checkbox").isChecked());
  await p.keyboard.press("Escape");
  await sample.waitFor({state:"hidden"});
  console.log("PASS portfolio cancellation and consent");
  await p.getByLabel("Карта и финансы").first().click();
  const wallet=p.locator(".finance");
  await click(wallet,"Скрыть суммы");
  await click(wallet,"Показать суммы");
  await click(wallet,"Оборот");
  await shot("wallet");
  await click(wallet,"Закрыть");
  await wallet.waitFor({state:"hidden"});
  await p.locator(".mobile-more").click();
  await click(p.locator(".sheet.on"),"Настройки");
  await p.locator(".profile-logout").waitFor();
  await shot("settings");
  await p.keyboard.press("Escape");
  await p.waitForTimeout(500);
  await p.goto(origin+"#/");
  await p.locator(".uw-title").first().waitFor();
  await button(p,"ИИ-компаньон XORUS").tap();
  await click(p,"Клавиатура");
  await p.setViewportSize({width:320,height:440});
  await p.getByLabel("Запрос",{exact:true}).fill("Как работает приёмка?");
  await shot("ai-keyboard");
  const answer=p.waitForResponse(origin+"/api/ai/consult");
  await click(p,"Отправить");
  assert.equal((await answer).status(),200);
  await p.keyboard.press("Escape");
  await p.locator(".ai-studio").waitFor({state:"hidden"});
  console.log("PASS wallet, settings, companion and simulated keyboard");
  await p.context().close();
}
async function more(){
  const mod=await open(375);
  await login(mod,true);
  await mod.route("**/api/mod/users",r=>r.abort(),{times:1});
  await mod.goto(origin+"#/mod/users");
  await click(mod,"Попробовать снова");
  await mod.locator(".mod-accounts .logi").first().waitFor();
  await mod.context().close();
  console.log("PASS admin users after outage");
  const p=await open(320);
  await p.goto(origin+"#/sites");
  await click(p,"Разместить лот");
  await click(p,"Войти по логину");
  await p.locator("[autocomplete=username]").fill("alex_pro");
  await p.locator("[autocomplete=current-password]").fill("XorusUser#2026");
  await button(p,"Войти").last().click();
  const form=p.locator("dialog.sh-popup[open] form");
  const title="Сайт синтетической студии";
  await form.getByLabel(/Заголовок/).fill(title);
  await form.getByLabel(/Подробное описание/).fill("Каталог студии с примерами выполненных работ для проверки интерфейса");
  await p.route("**/api/sites",r=>r.abort(),{times:1});
  await click(form,"Опубликовать лот");
  await form.getByRole("alert").waitFor();
  assert.equal(await form.getByLabel(/Заголовок/).inputValue(),title);
  await click(form,"Опубликовать лот");
  await form.waitFor({state:"hidden"});
  await p.reload();
  await p.getByText(title,{exact:true}).first().waitFor();
  await p.context().close();
  console.log("PASS guest site login, retry and persist");
  const expired=await open(390);
  await expired.evaluate(()=>sessionStorage.setItem("xorus-localonly","expired-fixture"));
  await expired.reload();
  await button(expired,"Войти").first().waitFor();
  assert.equal(await expired.evaluate(()=>sessionStorage.getItem("xorus-localonly")),null);
  await expired.context().close();
  console.log("PASS expired session reload returns to guest");
}
async function tour(){
  const p=await open(320);
  await audit(p,"guest");
  await click(p,"Войти");
  await button(p,"Войти по логину").waitFor();
  await audit(p,"auth");
  await click(p,"Войти по логину");
  await audit(p,"password");
  await click(p,"Не помнишь пароль?");
  await audit(p,"reset");
  await p.keyboard.press("Escape");
  for(const path of ["how-it-works","privacy","terms","rules","help","radar","sites","u/1","unknown"])
    await route(p,"/"+path,"guest-"+path.replace("/","-"));
  await route(p,"/","feed");
  await p.locator("a.uw-title").first().click();
  await p.waitForTimeout(480);
  await audit(p,"task");
  await p.context().close();
  const user=await open(390);
  await login(user);
  for(const path of ["","profile","deals","chats","services","radar","sites","appeal","help","support","u/1"])
    await route(user,"/"+path,"artist-"+(path||"home").replace("/","-"));
  await route(user,"/","home");
  await user.route("**/api/notifications",r=>r.abort(),{times:1});
  await click(user,"Уведомления");
  const alerts=user.getByRole("dialog",{name:"Уведомления"});
  await click(alerts,"Попробовать снова");
  await alerts.getByText("Нет уведомлений").waitFor();
  await user.waitForTimeout(480);
  await audit(user,"alerts");
  await click(alerts,"Закрыть");
  await user.waitForTimeout(500);
  await user.setViewportSize({width:390,height:790});
  await click(user,"Создать объявление");
  await user.waitForTimeout(450);
  await audit(user,"choose",false);
  await click(user,"Разместить задачу");
  await user.getByPlaceholder("Обложка для подкаста").waitFor();
  await user.getByRole("dialog",{name:"Создать объявление"}).waitFor({state:"detached"});
  await audit(user,"composer");
  for(const path of ["","profile","deals","chats","services"])
    await route(user,"/"+path,"buyer-"+(path||"home"));
  await user.context().close();
  const mod=await open(1366);
  await login(mod,true);
  for(const path of ["mod","mod/case/1","mod/users","mod/appeals","mod/log","mod/dashboard","profile"])
    await route(mod,"/"+path,"admin-"+path.replaceAll("/","-"));
  await mod.context().close();
}
try {
  for await(const line of createInterface({input:stand.stdout})){
    const port=/^Pilot loopback port (\d+)$/.exec(line)?.[1];
    if(port){origin="http://127.0.0.1:"+port;break}
  }
  clearTimeout(timer);
  assert(origin);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  const flows=process.argv.includes("--flows");
  if(flows){ await more(); await exercise(); } else await tour();
  assert.deepEqual(errors,[]);
  assert.deepEqual(requests,flows?[[401,"/api/me"],[503,"/api/sites"]]:[]);
  for(const row of rows){
    const context=row.name+" at "+row.width;
    assert.deepEqual(row.unreachable,[],context+" obscured after scroll");
    assert(row.scroll<=row.width,context+" horizontal scroll");
    assert.deepEqual(row.items.filter(i=>i.off||i.blocked||i.overflow),[],context+" inaccessible or overflowing controls");
  }
} finally {
  clearTimeout(timer);
  await writeFile(dir+(process.argv.includes("--flows")?"/flows.json":"/audit.json"),JSON.stringify({rows,requests,errors}));
  for(const ctx of browser?.contexts()||[])await ctx.pages()[0]?.screenshot({path:dir+"/last.png"}).catch(()=>{});
  stand.kill();
  await browser?.close();
  await exited;
  console.log("Audited",rows.length,"screens",rows.reduce((n,r)=>n+r.items.length,0),"controls",errors.slice(0,4),requests.slice(0,4));
}
