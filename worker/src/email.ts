export type MailSettings = {
  XORUS_MAIL_PROVIDER?: string;
  XORUS_POSTBOX_IAM_TOKEN?: string;
  XORUS_EMAIL_KEY?: string;
  XORUS_EMAIL_FROM?: string;
  XORUS_EMAIL_CODE_SECRET?: string;
  XORUS_TEST_MAIL?: string;
};

export const mailAvailable = (env: MailSettings) =>
  !!env.XORUS_EMAIL_FROM && (env.XORUS_EMAIL_CODE_SECRET?.length ?? 0) >= 32 &&
  (env.XORUS_MAIL_PROVIDER === "postbox"
    ? !!env.XORUS_POSTBOX_IAM_TOKEN?.trim() && !!readEmail(env.XORUS_EMAIL_FROM)
    : (!env.XORUS_MAIL_PROVIDER || env.XORUS_MAIL_PROVIDER === "resend") && !!env.XORUS_EMAIL_KEY);

export const mailChallengeAvailable = (env: MailSettings) =>
  mailAvailable(env) || (env.XORUS_TEST_MAIL === "1" && (env.XORUS_EMAIL_CODE_SECRET?.length ?? 0) >= 32);

export function readEmail(input: unknown) {
  const email = typeof input === "string" ? input.trim().toLowerCase() : "";
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email) ? email : "";
}

export async function sendMail(env: MailSettings, to: string, subject: string, body: string) {
  if (!mailAvailable(env)) return false;
  try {
    if (env.XORUS_MAIL_PROVIDER === "postbox") {
      // No automatic resend after an ambiguous response. Only the latest OTP is valid.
      const res = await fetch("https://postbox.cloud.yandex.net/v2/email/outbound-emails", {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(8000),
        headers: { "X-YaCloud-SubjectToken": env.XORUS_POSTBOX_IAM_TOKEN!, "Content-Type": "application/json" },
        body: JSON.stringify({
          FromEmailAddress: env.XORUS_EMAIL_FROM, Destination: { ToAddresses: [to] },
          Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: body } } } },
        }),
      });
      if (res.status !== 200) return false;
      const result = await res.json() as { MessageId?: unknown };
      return typeof result.MessageId === "string" && result.MessageId.trim().length > 0;
    }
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
