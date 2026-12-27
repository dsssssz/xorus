// Платёжный провайдер ведёт внутренний журнал операций.
//
// Модель денег (правки Founder Pack, 19.12.2026):
//  • минимальный заказ и минимальный вывод - 500 ₽ (выплаты через СБП);
//  • заказчик платит цену + комиссию сервиса 5% сверху (fee = round(price × 0.05));
//  • исполнитель получает цену целиком;
//  • при выводе через СБП исполнитель платит ровно 3% от суммы вывода;
//  • автоприёмка срабатывает через 72 часа после сдачи работы, если заказчик не ответил и не открыл спор;
//  • сценарий «Заказчик не отвечает» доступен через 48 часов после сдачи работы.
export interface LedgerWriter {
  add(userId: number, dealId: number | null, type: string, amount: number, note: string): void;
}
type D = { id: number; customer_id: number; teen_id: number; amount: number; fee: number };
export interface PaymentProvider {
  readonly mode: "test" | "live";
  /** Деньги заказчика (цена + комиссия) уходят на удержание */
  hold(deal: D): { ok: boolean; error?: string };
  /** Выплата исполнителю: part=1 - вся цена; 0.5 - половина цены, комиссия только с этой половины */
  release(deal: D, part?: number): { payout: number; fee: number };
  /** Точная выплата исполнителю с заранее рассчитанной сервером пропорцией */
  releaseExact(deal: D, payout: number, fee: number): { payout: number; fee: number };
  /** Возврат заказчику: по умолчанию всё, что он внёс (цена + комиссия) */
  refund(deal: D, sum?: number): number;
}
export const FEE_RATE = 0.05;
export const WITHDRAW_RATE = 0.03;
export const WITHDRAW_MIN = 500;
export { TASK_MIN } from "../../shared/delivery";
export const AUTO_ACCEPT_HOURS = 72;
export const AUTO_ACCEPT_MS = AUTO_ACCEPT_HOURS * 3600000;
export const NO_RESPONSE_HOURS = 48;
export const NO_RESPONSE_MS = NO_RESPONSE_HOURS * 3600000;
export const DEFAULT_PAYMENT_WINDOW_MIN = 24 * 60; // 24 часа на оплату после принятия оффера (настраивается)
export const DEFAULT_MAX_REVISIONS = 2;             // макс. количество возвратов на доработку (настраивается)
export const DEFAULT_REVISION_HOURS = 48;           // срок на одну доработку (настраивается)

export function feeOf(amount: number) { return Math.round(amount * FEE_RATE); }
export function totalOf(amount: number) { return amount + feeOf(amount); }
export function withdrawFeeOf(amount: number) { return Math.round(amount * WITHDRAW_RATE); }

export interface SplitBreakdown {
  teenPercent: number;
  teenPayout: number;
  fee: number;
  customerRefund: number;
  total: number;
}

/**
 * Единый серверный расчёт пропорционального разделения удержанной суммы.
 * Гарантирует: teenPayout + fee + customerRefund === deal.amount + deal.fee.
 */
export function computeSplit(
  deal: { amount: number; fee: number },
  opts: { teenPercent?: number; teenAmount?: number }
): SplitBreakdown {
  const total = deal.amount + deal.fee;
  let teenPayout: number;
  if (opts.teenAmount !== undefined && Number.isFinite(opts.teenAmount)) {
    teenPayout = Math.round(opts.teenAmount);
  } else if (opts.teenPercent !== undefined && Number.isFinite(opts.teenPercent)) {
    teenPayout = Math.round((deal.amount * opts.teenPercent) / 100);
  } else {
    throw new Error("Укажи процент или сумму исполнителю");
  }
  if (teenPayout < 0 || teenPayout > deal.amount) {
    throw new Error("Сумма исполнителю должна быть от 0 до " + deal.amount + " ₽");
  }
  const fee = teenPayout === 0 ? 0 : teenPayout === deal.amount ? deal.fee : Math.round((deal.fee * teenPayout) / deal.amount);
  const customerRefund = total - teenPayout - fee;
  const teenPercent = deal.amount > 0 ? Math.round((teenPayout / deal.amount) * 100) : 0;
  return { teenPercent, teenPayout, fee, customerRefund, total };
}

// A funded escrow can be distributed locally in either mode.
export class EscrowLedger {
  constructor(protected ledger: LedgerWriter) {}
  release(deal: D, part = 1) {
    const gross = part === 1 ? deal.amount : Math.round(deal.amount * part);
    const fee = part === 1 ? deal.fee : Math.round(deal.fee * gross / deal.amount);
    return this.releaseExact(deal, gross, fee);
  }
  releaseExact(deal: D, payout: number, fee: number) {
    if (payout > 0 || fee > 0) {
      this.ledger.add(0, deal.id, "escrow_out", -(payout + fee), "Снято с удержания");
    }
    if (payout > 0) this.ledger.add(deal.teen_id, deal.id, "release", payout, "Выплата за сделку");
    if (fee > 0) this.ledger.add(-1, deal.id, "fee", fee, "Комиссия сервиса (оплатил заказчик)");
    return { payout, fee };
  }
}

export class TestMoneyProvider extends EscrowLedger implements PaymentProvider {
  readonly mode = "test" as const;
  constructor(ledger: LedgerWriter, private balanceOf: (userId: number) => number) { super(ledger); }
  hold(deal: D) {
    const total = deal.amount + deal.fee;
    if (this.balanceOf(deal.customer_id) < total) return { ok: false, error: "Недостаточно средств на балансе XORUS." };
    this.ledger.add(deal.customer_id, deal.id, "hold", -total, "Оплата на удержание: цена " + deal.amount + " ₽ + комиссия сервиса " + deal.fee + " ₽");
    this.ledger.add(0, deal.id, "escrow_in", total, "Деньги на удержании");
    return { ok: true };
  }
  refund(deal: D, sum?: number) {
    const s = sum ?? deal.amount + deal.fee;
    if (s > 0) { this.ledger.add(0, deal.id, "escrow_out", -s, "Снято с удержания"); this.ledger.add(deal.customer_id, deal.id, "refund", s, "Возврат заказчику"); }
    return s;
  }
}

export interface PaymentEnv {
  PAYMENTS_MODE?: string;
  PAY_PROVIDER_URL?: string;
  PAY_SHOP_ID?: string;
  PAY_SECRET_KEY?: string;
  PAY_WEBHOOK_SECRET?: string;
  ISOLATED_TEST?: string;
}

export type PaymentStatus = "pending" | "succeeded" | "failed" | "canceled";
export interface ProviderOpResult { providerRef: string; status: PaymentStatus }
type Transfer = { idempotencyKey: string; amount: number };
type Hold = Transfer & { dealId: number; fee: number; description?: string; metadata?: Record<string,string|number> };
type Capture = Transfer & { dealId: number; fee: number; providerRef: string };
type Refund = Transfer & { dealId: number; providerRef: string; reason?: string };
type Payout = Transfer & { userId: number; fee: number; destination?: string };

export interface LivePaymentGateway {
  createHold(params: Hold): Promise<ProviderOpResult>;
  captureOrRelease(params: Capture): Promise<ProviderOpResult>;
  createRefund(params: Refund): Promise<ProviderOpResult>;
  createPayout(params: Payout): Promise<ProviderOpResult>;
  verifyWebhookSignature(rawBody: string, signatureHeader: string|null): Promise<boolean>;
}

const utf8 = new TextEncoder();
function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", utf8.encode(secret), { name:"HMAC", hash:"SHA-256" }, false, ["sign","verify"]);
}
export async function computeWebhookHmac(rawBody: string, secret: string): Promise<string> {
  const bytes = await crypto.subtle.sign("HMAC", await hmacKey(secret), utf8.encode(rawBody));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2,"0")).join("");
}
export async function verifyWebhookHmac(rawBody: string, signatureHeader: string|null, secret: string): Promise<boolean> {
  const hex = signatureHeader?.trim().replace(/^sha256=/i,"");
  if (!secret?.trim() || !hex || !/^[a-f0-9]{64}$/i.test(hex)) return false;
  const signature = Uint8Array.from(hex.match(/../g)!, pair => parseInt(pair,16));
  return crypto.subtle.verify("HMAC", await hmacKey(secret), signature, utf8.encode(rawBody));
}

export class HttpError extends Error {
  constructor(public status: number, msg: string, public extra?: Record<string, unknown>) { super(msg); }
}

export class LiveMoneyProvider implements LivePaymentGateway {
  readonly mode = "live";
  constructor(private env: PaymentEnv) {}
  isConfigured() {
    const {PAY_PROVIDER_URL, PAY_SHOP_ID, PAY_SECRET_KEY, PAY_WEBHOOK_SECRET} = this.env;
    if (![PAY_PROVIDER_URL,PAY_SHOP_ID,PAY_SECRET_KEY,PAY_WEBHOOK_SECRET].every(x => typeof x==="string" && x.trim())) return false;
    try {
      const base = PAY_PROVIDER_URL!.trim();
      const url = new URL(base);
      if (url.username || url.password || url.search || url.hash) return false;
      return base.startsWith("https://") || (base.startsWith("http://") &&
        (this.env.ISOLATED_TEST==="1" || ["localhost","127.0.0.1","[::1]"].includes(url.hostname)));
    } catch { return false; }
  }
  requireConfigured() {
    if (!this.isConfigured()) throw new HttpError(503,"Платёжный провайдер не настроен. Проверь конфигурацию live-платежей.");
    return this;
  }
  verifyWebhookSignature(raw: string, signature: string|null) {
    return verifyWebhookHmac(raw,signature,this.env.PAY_WEBHOOK_SECRET || "");
  }
  createHold(params: Hold) { return this.post("payments",params); }
  captureOrRelease(params: Capture) { return this.post("payments/"+encodeURIComponent(params.providerRef)+"/capture",params); }
  createRefund(params: Refund) { return this.post("refunds",params); }
  createPayout(params: Payout) { return this.post("payouts",params); }

  private async post(path: string, params: Transfer): Promise<ProviderOpResult> {
    this.requireConfigured();
    try {
      const res = await fetch(this.env.PAY_PROVIDER_URL!.trim().replace(/\/+$/,"")+"/"+path,{
        method:"POST", redirect: "manual", signal: AbortSignal.timeout(15000),
        headers:{
          "Idempotency-Key":params.idempotencyKey, "Content-Type":"application/json",
          Authorization:"Basic "+btoa(this.env.PAY_SHOP_ID!.trim()+":"+this.env.PAY_SECRET_KEY!.trim())
        },
        body:JSON.stringify(params)
      });
      if (res.status >= 300 && res.status < 400) throw new HttpError(502,"Перенаправление провайдера запрещено (redirect)");
      if (!res.ok) throw new Error();
      const data = await res.json() as Record<string,unknown>;
      const ref = data.providerRef ?? data.provider_ref ?? data.id;
      const status = data.status;
      if (typeof ref!=="string" || !ref.trim() || ref.length>256 ||
          (status!=="pending" && status!=="succeeded" && status!=="failed" && status!=="canceled")) throw new Error();
      return {providerRef:ref.trim(),status};
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(502,"Ошибка платёжного провайдера");
    }
  }
}
