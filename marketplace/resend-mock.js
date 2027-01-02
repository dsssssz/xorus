// Server-only experiment. No transport, credentials, user directory or public endpoint.
// Future integration: sending-only RESEND_API_KEY on the server, never in browser code.
import { randomUUID, randomInt, createHash } from "node:crypto";
const digest = (s) => createHash("sha256").update(s).digest("hex");
const neutral = "Если запрос допустим, проверьте код.";
export function mockCodes({
  mock,
  now = Date.now,
  timeout = 1500,
  sender = "codes@mail.xoruswork.ru",
  budget = 12,
} = {}) {
  if (!["codes", "noreply"].some((s) => sender === s + "@mail.xoruswork.ru"))
    throw Error("Invalid sender");
  const active = new Map(),
    requests = new Map();
  let day = -1,
    used = 0;
  async function request(address, ip, requestId) {
    const t = now();
    if (
      !mock ||
      !/^pilot\d{1,2}@example\.invalid$/.test(address) ||
      !/^127\.0\.0\.\d{1,3}$/.test(ip) ||
      !Number.isSafeInteger(requestId)
    )
      return neutral;
    if (Math.floor(t / 86400000) !== day) {
      day = Math.floor(t / 86400000);
      used = 0;
    }
    for (const [id, r] of requests)
      if (t - r.time >= 86400000) requests.delete(id);
    const recent = [...requests.values()].filter((r) => t - r.time < 60000);
    const id = digest(address + ":" + requestId);
    if (
      used >= budget ||
      requests.has(id) ||
      recent.filter((r) => r.ip === ip).length >= 5 ||
      recent.filter((r) => r.address === address).length >= 2
    )
      return neutral;
    used++;
    requests.set(id, { time: t, address, ip });
    const code = String(randomInt(100000, 1000000)),
      salt = randomUUID();
    const entry = {
      salt,
      hash: digest(salt + code),
      expires: t + 300000,
      left: 5,
      ready: false,
    };
    active.set(address, entry);
    // Only retry an explicit 429, once with the same id. Timeout means unknown delivery.
    for (let n = 0; n < 2; n++) {
      let timer;
      try {
        const status = await Promise.race([
          mock({ sender, address, id, code }),
          new Promise(
            (resolve) => (timer = setTimeout(() => resolve(0), timeout)),
          ),
        ]);
        if (status === 429 && n === 0) continue;
        entry.ready = status === 200 && now() < entry.expires;
        break;
      } catch {
        break;
      } finally {
        clearTimeout(timer);
      }
    }
    return neutral;
  }
  function consume(address, code) {
    const x = active.get(address);
    if (!x || !x.ready || now() >= x.expires || x.left <= 0) return false;
    x.left--;
    if (typeof code !== "string" || digest(x.salt + code) !== x.hash)
      return false;
    active.delete(address);
    return true;
  }
  return { request, consume };
}
