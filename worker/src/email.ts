export type MailSettings = {
  XORUS_EMAIL_KEY?: string;
  XORUS_EMAIL_FROM?: string;
  XORUS_EMAIL_CODE_SECRET?: string;
  XORUS_TEST_MAIL?: string;
};

export const mailAvailable = (env: MailSettings) =>
  !!env.XORUS_EMAIL_KEY && !!env.XORUS_EMAIL_FROM && (env.XORUS_EMAIL_CODE_SECRET?.length ?? 0) >= 32;

export const mailChallengeAvailable = (env: MailSettings) =>
  mailAvailable(env) || (env.XORUS_TEST_MAIL === "1" && (env.XORUS_EMAIL_CODE_SECRET?.length ?? 0) >= 32);

export function readEmail(input: unknown) {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ? email : "";
}

export async function sendMail(env: MailSettings, to: string, subject: string, body: string) {
  if (!mailAvailable(env)) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Bearer " + env.XORUS_EMAIL_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.XORUS_EMAIL_FROM, to: [to], subject, text: body }),
    });
    // redirect: "manual" keeps 3xx visible; treat it as a refused redirect.
    if (response.status >= 300 && response.status < 400) return false;
    return response.ok;
  } catch {
    return false;
  }
}

export async function emailProof(secret: string, key: string, code: string) {
  const enc = new TextEncoder();
  const signingKey = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", signingKey, enc.encode(key + "\n" + code));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}
