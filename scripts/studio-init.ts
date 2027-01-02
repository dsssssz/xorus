// Explicit provisioning of a new synthetic database. Never imported by the application.
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { initStorage } from "../studio/storage";
import { industries, type Job, type Role } from "../studio/contract";
import { setupTotp } from "../worker/src/totp";

export async function provision(dir: string) {
  const runtime = await initStorage(dir);
  const db = runtime.api;
  const credentials: Record<string, { password: string; factor?: string }> = {};
  try {
    const now = Date.now();
    function account(role: Role, login: string, name: string) {
      const type =
        role === "admin" ? "moderator" : role === "maker" ? "teen" : "customer";
      const password = randomBytes(24).toString("base64url"),
        salt = randomBytes(16);
      const hash =
        "pbkdf2:100000:" +
        pbkdf2Sync(password, salt, 100000, 32, "sha256").toString("base64");
      const id = db.run(
        "INSERT INTO users(login,name,role,age_band,consent,demo,age_verified_at,created_at,terms_at,verified_email,pw_hash,pw_salt) VALUES(?,?,?,'18+',1,0,?,?,?,?,?,?)",
        login,
        name,
        type,
        now,
        now,
        now,
        login + "@example.invalid",
        hash,
        salt.toString("base64"),
      );
      db.run("INSERT INTO pilot_members(uid,role) VALUES(?,?)", id, role);
      credentials[login] = { password };
      if (role === "admin" || role === "manager") {
        const { secret } = setupTotp(login);
        db.run(
          "INSERT INTO mod_totp(user_id,secret,enabled,enabled_at) VALUES(?,?,1,?)",
          id,
          secret,
          now,
        );
        credentials[login].factor = secret;
      }
      return id;
    }
    const manager = account("manager", "manager", "XORUS Studio");
    account("manager", "othermanager", "Другой менеджер");
    const admin = account("admin", "admin", "Контроль");
    for (const [i, id] of [
      account("maker", "maker", "Север"),
      account("maker", "alternate", "Луч"),
    ].entries()) {
      db.run(
        "UPDATE users SET about=?,verified_by=? WHERE id=?",
        i ? "Формы и интеграции" : "Адаптив и каталоги",
        admin,
        id,
      );
      db.run(
        "INSERT INTO portfolio_items(user_id,title,voluntary,client_consent) VALUES(?,?,1,1)",
        id,
        i ? "Личная учебная панель" : "Каталог изделий",
      );
    }
    const companies = [
      ["Бюро «Контур»", "Казань", "Запросы на мебель теряются в переписке"],
      ["Школа «Высота»", "Томск", "Нужна запись на занятия"],
      ["Цех «Модуль»", "Пермь", "Покупатели не находят характеристики изделий"],
    ];
    const token = db.startSession(
      new Request("http://localhost/studio"),
      manager,
      60000,
    );
    for (const [i, [name, city, problem]] of companies.entries()) {
      const client = account(
        "client",
        i ? "client" + (i + 1) : "client",
        "Учебный клиент " + (i + 1),
      );
      const res = await db.fetch(
        new Request("http://localhost/api/radar/companies", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name,
            city,
            niche: industries[i],
            issues: problem,
            contactName: "demo-" + (i + 1) + "@example.invalid",
          }),
        }),
      );
      if (!res.ok) throw Error("Radar seed failed " + res.status);
      const { id } = (await res.json()) as { id: number };
      const job: Job = {
        id,
        title: name,
        sector: industries[i],
        rev: 0,
        rounds: 0,
        stage: "lead",
        events: [],
        versions: [],
      };
      db.run(
        "INSERT INTO pilot_jobs VALUES(?,?,?,?)",
        id,
        manager,
        client,
        JSON.stringify(job),
      );
    }
    db.run("DELETE FROM sessions");
    db.run("UPDATE studio_private SET purpose='synthetic-rf-staging'");
    return credentials;
  } finally {
    await runtime.close();
  }
}
if (import.meta.main) {
  process.umask(0o077);
  if (!process.stdout.isTTY && process.argv[2] !== "--test-pipe")
    throw Error("Use an interactive terminal only");
  console.log(JSON.stringify(await provision(process.env.STUDIO_DIR || "")));
}
