// Run after bun run build. Stand and browser share a network namespace.
// No remote API parameter, persistent browser profile or external test credentials.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createRequire} from "node:module";
import {createInterface} from "node:readline";
import {once} from "node:events";
import {mkdir} from "node:fs/promises";
const {chromium} = createRequire(import.meta.url)("playwright");
const stand = spawn("bun", ["scripts/dev-market.ts"], {
  env: {PATH:process.env.PATH, XORUS_E2E:"1"}, stdio:["ignore","pipe","inherit"],
});
const exited = once(stand, "exit");
const output = createInterface({input:stand.stdout});
const timer = setTimeout(()=>stand.kill(), 20000);
const errors = [];
let browser, origin;

const button = (p,name) => p.getByRole("button",{name,exact:true});
const click = (p,name) => button(p,name).first().click();
const shown = (p,text) => p.getByText(text,{exact:true}).first().waitFor();
const cards = p => p.locator("article.uw-card");
const card = (p,title) => cards(p).filter({hasText:title});
const task = "Нужен сценарий про маяк";
const service = "Напишу сценарий про маяк";
const scope = "Сценарий ролика про маяк";
const note = "Добавь в финал звук колокола";
const ready = "Согласуем сценарий про маяк";

async function open(width) {
  const page = await browser.newPage({viewport:{width,height:844},serviceWorkers:"block"});
  page.setDefaultTimeout(12500);
  const ctx = page.context();
  await ctx.route("**/*",route=>{
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.pathname.startsWith("/api/")) errors.push("external API blocked: "+url.hostname);
    return route.abort();
  });
  await ctx.routeWebSocket("**/*",ws=>ws.close());
  page.on("pageerror",err=>errors.push(err.message));
  page.on("response",r=>{if(r.status()>=500) errors.push(r.status()+" "+new URL(r.url()).pathname)});
  await page.goto(origin);
  await cards(page).nth(1).waitFor();
  await page.evaluate(()=>document.fonts.ready);
  await page.screenshot({path:".wbuild/pilot-"+width+".png",animations:"disabled"});
  const rect = async selector=>{
    const {x,y,width,height} = await page.locator(selector).first().boundingBox();
    return [x,y,width,height].map(Math.round);
  };
  const bounds = await Promise.all(["header",width===390?"nav.tabbar":"nav","article.uw-card","article.uw-card:nth-of-type(2)"].map(rect));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  assert.equal(bounds[2][1],bounds[3][1]);
  assert(bounds[2][0]+bounds[2][2]<=bounds[3][0]);
  assert(bounds[3][0]+bounds[3][2]<=width);
  assert.match(await cards(page).first().innerText(),/Задача/);
  assert.match(await cards(page).nth(1).innerText(),/Услуга/);
  console.log("Guest layout",width,JSON.stringify(bounds));
  await click(page,"Войти");
  await click(page,"Войти по логину");
  return page;
}

async function login(page,user,password) {
  await page.locator('[autocomplete="username"]').fill(user);
  await page.locator('[autocomplete="current-password"]').fill(password);
  await button(page,"Войти").last().click();
  await button(page,"Уведомления").waitFor();
}

async function recover(page) {
  await click(page,"Не помнишь пароль?");
  await page.getByLabel("Логин или подтверждённая почта").fill("alex_pro");
  const pending = page.waitForResponse(origin+"/api/auth/reset/start");
  await click(page,"Получить код");
  const {testCode} = await (await pending).json();
  assert.match(testCode,/^\d{6}$/);
  await page.locator('[autocomplete="one-time-code"]').fill(testCode);
  await click(page,"Проверить код");
  await click(page,"Задать новый пароль");
  await page.locator('[autocomplete="new-password"]').fill("Synthetic-Restored!42");
  await click(page,"Сохранить пароль");
  await login(page,"alex_pro","Synthetic-Restored!42");
}

async function deliver(page,v) {
  await click(page,"Сдать работу");
  const sheet = page.locator(".cd-sheet");
  await sheet.getByPlaceholder("Результат и файлы").fill("Загорается огонь маяка. Корабль меняет курс."+(v===2?" Звон колокола.":""));
  await sheet.locator('input[type=file]').setInputFiles({
    name:"scene"+v+".txt",mimeType:"text/plain",buffer:Buffer.from("Scene "+v+" lighthouse"),
  });
  await shown(sheet,"Файл 1 · TXT · Убрать");
  await click(sheet,"Сдать работу");
  await sheet.waitFor({state:"hidden"});
  await page.getByText(new RegExp("Сдана версия работы v"+v)).first().waitFor();
}

async function run() {
  const buyer = await open(390);
  const seller = await open(1366);
  await recover(buyer);
  await login(seller,"pilot_mayak","Pilot-Fixture!42");
  console.log("PASS password reset and two independent logins");

  await click(buyer,"Создать объявление");
  await click(buyer,"Разместить задачу");
  await buyer.getByPlaceholder("Обложка для подкаста").fill(task);
  await buyer.getByPlaceholder("Требования, результат и формат сдачи").fill("Написать короткий сценарий о маяке и шторме для ролика.");
  await click(buyer,"Тексты");
  await buyer.locator("select").selectOption("txt");
  await click(buyer,"Проверить");
  await click(buyer,"Опубликовать");
  const manage=buyer.getByRole("region",{name:"Управление объявлением"});
  await click(manage,"Редактировать");
  const description=manage.getByLabel("Описание и ТЗ");
  const published=await description.inputValue();
  await description.fill("Отменённый черновик изменения задачи.");
  await click(manage,"Отмена");
  await click(manage,"Редактировать");
  assert.equal(await description.inputValue(),published);
  const revised=published+" Указать длительность сцен.";
  await description.fill(revised);
  await click(manage,"Сохранить изменения");
  await buyer.getByText(revised,{exact:true}).first().waitFor();
  await buyer.reload();
  await buyer.getByText(revised,{exact:true}).first().waitFor();
  console.log("PASS edit cancellation and persisted revision");
  await buyer.locator(".task-sheet.on").getByRole("button",{name:"Назад"}).click();
  console.log("PASS mobile switch to customer and publish task");

  const search = seller.getByPlaceholder("Найти объявление или описать для ИИ");
  await seller.route("**/api/task-feed?*",route=>route.abort(),{times:1});
  await search.fill("маяк");
  await seller.getByText(/Не удалось загрузить объявления/).waitFor();
  await click(seller,"Повторить");
  await card(seller,task).waitFor();
  await click(seller,"Тексты");
  await cards(seller).nth(1).waitFor({state:"detached"});
  await click(card(seller,task),"В избранное");
  await click(seller,"Сбросить");
  await search.fill("");
  const other = "Напишу сценарий для бота";
  await click(card(seller,other),"В избранное");
  await click(seller,"Избранное");
  await cards(seller).nth(2).waitFor({state:"detached"});
  await card(seller,other).waitFor();
  await card(seller,task).waitFor();
  assert.equal(await cards(seller).count(),2);
  console.log("PASS mixed favorites, search, category, network failure and retry");

  await click(card(seller,task),"Откликнуться");
  await seller.getByPlaceholder("План работы и срок сдачи").fill("Напишу короткий сценарий за два дня. Предложу две концовки.");
  const mutations = [];
  for (const page of [buyer,seller]) page.on("request",r=>{
    if (r.method()==="POST") mutations.push(new URL(r.url()).pathname);
  });
  await seller.locator(".brief-swipe").dblclick();
  await click(seller,"Открыть чат");
  // Lose the HTTP response *after* the stand has committed the message.
  let savedMessage;
  await seller.route("**/api/chats/*/messages",async r=>{
    savedMessage=await (await r.fetch()).json();
    await r.abort();
  },{times:1});
  await seller.getByPlaceholder("Сообщение").fill(ready);
  await click(seller,"Отправить");
  const replay=seller.waitForResponse(r=>r.url().endsWith("/messages") && r.request().method()==="POST");
  await click(seller,"Повторить");
  const duplicate=await (await replay).json();
  assert(duplicate.duplicate&&duplicate.id===savedMessage.id);
  await click(seller,"Зафиксировать условия");
  await seller.locator('textarea[name="scope"]').fill(scope);
  await click(seller,"Предложить условия");
  await buyer.locator("nav").getByText("Чаты").click();
  await buyer.getByText("Тест Маяк",{exact:true}).first().click();
  await buyer.locator(".convo").getByText(ready).first().waitFor();
  await click(buyer,"Подтвердить условия");
  await button(buyer,"Подтвердить условия").waitFor({state:"hidden"});
  await click(buyer,"Оффер");
  assert.equal(await buyer.locator("textarea").inputValue(),scope);
  await button(buyer,"Отправить").last().click();
  await click(seller,"Принять");
  await buyer.getByRole("button",{name:/Внести .* на удержание/}).first().dblclick();
  await shown(buyer,"Тестовая операция");
  await click(buyer,"Готово");
  console.log("PASS response, chat, agreed terms, offer and test hold");

  await deliver(seller,1);
  await buyer.locator('a[href*="deal"]').first().click();
  await button(buyer,"Принять работу").waitFor();
  await buyer.locator("details.deal-attachments summary").click();
  const vault=buyer.getByRole("region",{name:"Файлы сделки"});
  let uploaded;
  await buyer.route("**/api/deals/*/files?*",async r=>{
    uploaded=await (await r.fetch()).json();
    await r.abort();
  },{times:1});
  const chooser=buyer.waitForEvent("filechooser");
  await click(vault,"Загрузить файл");
  await (await chooser).setFiles({name:"source.txt",mimeType:"text/plain",buffer:Buffer.from("Synthetic source")});
  const retry=buyer.waitForResponse(r=>r.url().includes("/files?role=source"));
  await click(vault,"Повторить");
  const retried=await (await retry).json();
  assert(retried.duplicate && retried.file.id===uploaded.file.id);
  await shown(vault,"Исходники (1)");
  console.log("PASS retries after lost message and file acknowledgements");
  const download = buyer.waitForEvent("download");
  await buyer.getByRole("button",{name:/Скачать файл 1/}).first().click();
  const file = await download;
  const chunks = [];
  for await (const chunk of await file.createReadStream()) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString(),"Scene 1 lighthouse");
  await click(buyer,"Действия по сделке");
  await buyer.getByText(/^Вернуть на доработку/).click();
  await buyer.getByPlaceholder(/Замечания по ТЗ/).fill(note);
  await click(buyer,"Отправить на доработку");
  await shown(buyer,"Работа отправлена на доработку");
  await deliver(seller,2);
  await buyer.reload();
  await buyer.getByText(/Версия v2:/).first().waitFor();
  await click(buyer,"Принять работу");
  await click(buyer,"Продолжить");
  await click(buyer,"5 из 5");
  await buyer.getByLabel("Отзыв",{exact:true}).selectOption({index:1});
  await click(buyer,"Оставить отзыв");
  await buyer.getByText(/^Твой отзыв · ★ 5/).waitFor();
  console.log("PASS TXT download, revision, v2 acceptance, test payout and review");

  await seller.locator("nav").getByText("Лента").click();
  await cards(seller).first().waitFor();
  await seller.setViewportSize({width:390,height:844});
  await click(seller,"Создать объявление");
  await click(seller,"Предложить услугу");
  const form = seller.locator(".sheet.on").filter({hasText:"Новая услуга"});
  await form.getByPlaceholder("Сверстаю афишу").fill(service);
  await form.locator("textarea").fill("Подготовлю два варианта финала для короткого фильма.");
  await form.locator("select").selectOption({label:"Тексты"});
  await click(form,"Опубликовать");
  await shown(seller,"Услуга опубликована");
  await buyer.locator("nav").getByText("Лента").click();
  await buyer.getByPlaceholder("Поиск объявлений").fill("маяк");
  await card(buyer,service).waitFor();
  assert.equal(await card(buyer,task).count(),0);
  for (const pattern of [/tasks\/\d+\/respond$/, /offers\/\d+\/accept$/, /deals\/\d+\/pay$/, /deals\/\d+\/accept$/, /deals\/\d+\/review$/]) {
    assert.equal(mutations.filter(path=>pattern.test(path)).length,1,String(pattern));
  }
  assert.deepEqual(errors,[]);
  console.log("PASS published service visible to buyer, closed task absent");
}

try {
  for await (const line of output) {
    const port = /^Pilot loopback port (\d+)$/.exec(line)?.[1];
    if (port) {origin = "http://127.0.0.1:"+port;break}
  }
  clearTimeout(timer);
  assert(origin,"Pilot fixture failed to start");
  await mkdir(".wbuild",{recursive:true});
  browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  await run();
} catch (e) {
  console.error(errors);
  for (const [i,ctx] of (browser?.contexts()??[]).entries()) {
    await ctx.pages()[0]?.screenshot({path:".wbuild/failure-"+i+".png",timeout:2000}).catch(()=>{});
  }
  throw e;
} finally {
  clearTimeout(timer);
  stand.kill();
  await browser?.close();
  await exited;
}
