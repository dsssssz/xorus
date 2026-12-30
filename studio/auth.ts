import type { XorusDB } from "../worker/src/index";
import { HttpError } from "../worker/src/payments";
import { ensure, exact } from "./process";
import type { Role } from "./contract";

const roleTypes = {
  manager: "customer",
  client: "customer",
  maker: "teen",
  admin: "moderator",
};
function member(db: XorusDB, me: any): Role {
  const role = db.one(
    "SELECT role FROM pilot_members WHERE uid=? AND active=1",
    me.id,
  )?.role as Role;
  ensure(
    role &&
      me.role === roleTypes[role] &&
      !me.demo &&
      me.status === "active" &&
      me.age_band === "18+" &&
      me.consent === 1 &&
      me.age_verified_at > 0,
    "Нет доступа",
    403,
  );
  if (role !== "admin") db.requirePilotWork(me);
  return role;
}
export function authorize(db: XorusDB, req: Request) {
  const me = db.auth(req);
  const role = member(db, me);
  if (role === "manager" || role === "admin") {
    ensure(
      db.totpStatus(me.id).totp_enabled && me.staff_confirmed && me.s_mfa,
      "Требуется подтверждённый вход",
      403,
    );
    if (role === "admin") db.requireConfirmedStaff(me);
  }
  return { me, role };
}

export async function login(db: XorusDB, body: unknown) {
  exact(body, ["login", "password", "code"]);
  const { login, password, code } = body;
  ensure(
    typeof login === "string" &&
      login.length <= 64 &&
      typeof password === "string" &&
      password.length <= 128 &&
      typeof code === "string" &&
      code.length <= 6,
  );
  const response = await db.fetch(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, password }),
    }),
  );
  const denied = new HttpError(
    401,
    "Проверьте логин, пароль и код подтверждения",
  );
  if (response.status === 429)
    throw new HttpError(429, "Слишком много попыток входа");
  if (!response.ok) throw denied;
  const { token } = (await response.json()) as { token: string };
  const req = new Request("http://localhost/api/auth/mfa/verify", {
    headers: { Authorization: "Bearer " + token },
  });
  try {
    const me = db.auth(req),
      role = member(db, me);
    if (role === "manager" || role === "admin") {
      if (!db.totpStatus(me.id).totp_enabled) throw denied;
      await db.verifyFactor(me, req, code, "login");
    }
    authorize(db, req);
    db.run(
      "UPDATE sessions SET expires_at=min(expires_at,?) WHERE token=?",
      Date.now() + 4 * 3600000,
      token,
    );
    return Response.json({ token });
  } catch {
    db.run("DELETE FROM sessions WHERE token=?", token);
    throw denied;
  }
}
