import {createRequire} from "node:module";
import assert from "node:assert/strict";
const {chromium}=createRequire(import.meta.url)("playwright");
const origin="https://localhost:18443";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
const errors=[];
try {
  for(const [login,width] of [["buyer",390],["artist",1366]]) {
    const path=process.env.HOME+"/"+login;
    const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",
      ignoreHTTPSErrors:true,clientCertificates:[{origin,certPath:path+".pem",keyPath:path+".key"}]});
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    await context.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin) return route.continue();
      errors.push("external request");
      return route.abort();
    });
    page.on("pageerror",()=>errors.push("page exception"));
    const button=name=>page.getByRole("button",{name,exact:true});
    await page.goto(origin);
    await button("Войти").first().click();
    await page.getByText("Вход через Telegram недоступен.",{exact:true}).waitFor();
    assert.equal(await button("Получить код в Telegram").count(),0);
    await button("Войти по логину").first().click();
    await page.getByText("Восстановление по коду недоступно.",{exact:false}).waitFor();
    await page.locator("[autocomplete=username]").fill(login);
    await page.locator("[autocomplete=current-password]").fill(process.env["TEST_"+login.toUpperCase()]);
    const result=page.waitForResponse(origin+"/api/auth/login");
    await button("Войти").last().click();
    assert.equal((await result).status(),200);
    await button("Уведомления").waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    console.log("mTLS browser sign-in OK",width);
    await context.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
// Playwright’s client certificate proxy can keep idle sockets after browser.close().
process.exit(0);
