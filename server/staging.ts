import {pbkdf2Sync, randomBytes} from "node:crypto";
import {readFileSync, realpathSync, statSync} from "node:fs";
import {isIPv4} from "node:net";
import {openRfDatabase, startRfServer} from "./rf-server";
import {origin} from "../deploy/staging/origin";
import {validRules} from "../worker/src/kupol";
import {mailAvailable} from "../worker/src/email";

const e = process.env;
function check(ok: unknown, field: string): asserts ok {
  if (!ok) throw Error(field);
}

export function configuration() {
  const url = origin();
  const ip = e.STAGE_BIND || "";
  check(isIPv4(ip) && /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip), "bind");
  const port = e.STAGE_API_PORT || "";
  check(/^[1-9]\d{3,4}$/.test(port) && +port >= 1024 && +port <= 65535 && port !== e.STAGE_PORT, "api port");
  check(e.PAYMENTS_MODE === "test" && e.XORUS_PILOT==="1" && e.XORUS_ALLOW_PUBLIC_REGISTRATION==="0"
    && e.DEMO_LOGIN==="0" && !Object.keys(e).some(k => e[k] && /^(PAY_|ADMIN_KEY|SEED_JSON|ISOLATED_TEST|XORUS_(TEST|OWNER|TG|STUDIO|EMAIL_KEY))/.test(k)), "unsafe flags");
  if (e.STAGE_SYSTEMD==="1") {
    check(e.XORUS_DATA_DIR==="/var/lib/xorus-stage/data" && e.XORUS_BACKUP_DIR==="/var/lib/xorus-stage/kv","archive paths");
    check(e.STAGE_WEB==="/srv/xorus-web" && e.STAGE_HOST!=="localhost","service paths");
  }
  const paths = [e.XORUS_DATA_DIR,e.XORUS_BACKUP_DIR,e.STAGE_WEB,e.XORUS_KUPOL_RULES_FILE];
  for (const p of paths) {
    check(p && p.startsWith("/") && p !== "/" && realpathSync(p) === p, "paths");
    check(!paths.some(other => other !== p && other?.startsWith(p+"/")), "nested paths");
  }
  check(new Set(paths).size===paths.length, "duplicate paths");
  for (const p of paths.slice(0,2)) check((statSync(p!).mode & 0o077)===0,"private directories");
  check(readFileSync(e.STAGE_WEB+"/stage-origin.txt","utf8") === url,"asset origin");
  check(validRules(readFileSync(e.XORUS_KUPOL_RULES_FILE!,"utf8")),"rules");
  const mail = {XORUS_MAIL_PROVIDER:e.XORUS_MAIL_PROVIDER, XORUS_EMAIL_FROM:e.XORUS_EMAIL_FROM,
    XORUS_POSTBOX_IAM_TOKEN:e.XORUS_POSTBOX_IAM_TOKEN, XORUS_EMAIL_CODE_SECRET:e.XORUS_EMAIL_CODE_SECRET};
  check(mail.XORUS_MAIL_PROVIDER==="off" ? !mail.XORUS_POSTBOX_IAM_TOKEN && !mail.XORUS_EMAIL_FROM && !mail.XORUS_EMAIL_CODE_SECRET :
    mail.XORUS_MAIL_PROVIDER==="postbox" && mailAvailable(mail), "mail");
  // Never forward process.env wholesale or pass bootstrap passwords to the Worker.
  return {...mail, XORUS_DATA_DIR:e.XORUS_DATA_DIR, XORUS_BACKUP_DIR:e.XORUS_BACKUP_DIR,
    XORUS_KUPOL_RULES_FILE:e.XORUS_KUPOL_RULES_FILE, HOST:"127.0.0.1", PORT:port,
    XORUS_TRUST_PROXY:"1", ALLOWED_ORIGINS:url, PAYMENTS_MODE:"test", XORUS_PILOT:"1",
    XORUS_ALLOW_PUBLIC_REGISTRATION:"0", DEMO_LOGIN:"0"};
}

function guard(req: Request) {
  const path = new URL(req.url).pathname;
  if (/^\/api\/(admin|auth\/(demo|register(-parent)?|owner-login|tg)|payments\/webhook|tg|push|mod\/(role|2fa\/(disable|setup|confirm))|parent\/invite)(\/|$)/.test(path))
    return new Response(null,{status:404});
  const from = req.headers.get("Origin");
  if ((from || req.method!=="GET" || req.headers.has("Upgrade")) && from !== origin())
    return new Response(null,{status:403});
}

async function database(env:ReturnType<typeof configuration>, init:boolean) {
  const db = await openRfDatabase({env});
  const {api} = db;
  try {
    api.tx(()=>{
      if (init && !api.one("SELECT 1 FROM users LIMIT 1")) {
        const otp = e.BOOT_TOTP;
        const now = Date.now();
        const passwords = new Set<string>();
        check(otp && /^[A-Z2-7]{32}$/.test(otp),"factor");
        for (const [login,role] of [["buyer","customer"],["artist","teen"],["operator","moderator"]]) {
          const pw = e["BOOT_"+login.toUpperCase()];
          check(pw && pw.length>=20 && pw.length<=64 && !passwords.has(pw),"bootstrap passwords");
          passwords.add(pw);
          const salt = randomBytes(16);
          const hash = "pbkdf2:100000:"+pbkdf2Sync(pw,salt,100000,32,"sha256").toString("base64");
          const id = api.run(`INSERT INTO users(login,name,role,age_band,pw_hash,pw_salt,consent,demo,created_at,
            terms_at,age_verified_at,verified_email,mod_role) VALUES(?,?,?,'18+',?,?,1,0,?,?,?,?,?)`,
            login,"Test "+login,role,hash,salt.toString("base64"),now,now,now,
            role==="moderator"?null:login+"@example.invalid",role==="moderator"?"owner":null);
          if(role==="customer") api.ledgerAdd(id,null,"topup",30000,"Синтетический баланс");
          if(role==="moderator") api.run("INSERT INTO mod_totp(user_id,secret,enabled,enabled_at) VALUES(?,?,1,?)",id,otp,now);
        }
        api.run("CREATE TABLE private_stage_v1 (id INTEGER PRIMARY KEY)");
      }
      check(api.one("SELECT 1 FROM sqlite_master WHERE type='table' AND name='private_stage_v1'"),"not a staging database");
      const mods = api.q("SELECT login,secret,enabled FROM users LEFT JOIN mod_totp ON users.id=mod_totp.user_id WHERE role='moderator'");
      check(mods.length===1 && mods[0].login==="operator" && mods[0].enabled && /^[A-Z2-7]{32}$/.test(mods[0].secret),"moderator");
      check(!api.one("SELECT 1 FROM users WHERE demo=1"),"demo users");
    });
  } finally { await db.close(); }
}

async function main() {
  const env = configuration();
  const action = process.argv[2];
  if (action==="health") {
    const res = await fetch("http://127.0.0.1:"+env.PORT+"/api/health",{signal:AbortSignal.timeout(2000)});
    const h = await res.json();
    const ready=await fetch("http://127.0.0.1:"+env.PORT+"/_rf/ready",{signal:AbortSignal.timeout(2000)});
    check(ready.ok && (await ready.json()).ready===true,"not ready");
    check(res.ok && h.ok && h.kupolRules && h.payments==="test" && h.demoLogin===false &&
      h.registrationOpen===false && !h.tg && h.emailLoginEnabled===mailAvailable(env),"health");
    return;
  }
  check(["init","check","serve"].includes(action),"command");
  // A missing persistent volume must not silently create a fresh database.
  if (action!=="init") {
    for (const name of ["xorus.sqlite","runtime.sqlite"])
      check(statSync(env.XORUS_DATA_DIR+"/"+name).size>0,"missing state");
  }
  if(action!=="init") check(!Object.keys(e).some(k=>k.startsWith("BOOT_")),"remove bootstrap secrets");
  await database(env,action==="init");
  if (action!=="serve") return;
  const {stop} = await startRfServer({env,guard});
  const shutdown = () => void stop().catch(()=>process.exit(1));
  process.once("SIGTERM",shutdown);
  process.once("SIGINT",shutdown);
}

if (import.meta.main) {
  process.umask(0o077);
  // Only constant messages may enter the operational journal.
  console.log=console.warn=console.error=()=>{};
  await main().then(()=>process.stdout.write("stage ready\n")).catch(()=>{
    process.stderr.write("stage check or startup failed\n");
    process.exitCode=1;
  });
}
