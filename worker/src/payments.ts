// Платёжный провайдер за интерфейсом. Сейчас — только тестовые деньги.
// Настоящий провайдер (ЮKassa «Безопасная сделка» или Т-Банк) подключается позже
// реализацией этого же интерфейса, без изменения логики сделок.
//
// Модель денег (правки Founder Pack, 19.12.2026):
//  • минимальный заказ и минимальный вывод — 500 ₽ (выплаты через СБП);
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
  /** Выплата исполнителю: part=1 — вся цена; 0.5 — половина цены, комиссия только с этой половины */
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

export class TestMoneyProvider implements PaymentProvider {
  readonly mode = "test" as const;
  constructor(private ledger: LedgerWriter, private balanceOf: (userId: number) => number) {}
  hold(deal: D) {
    const total = deal.amount + deal.fee;
    if (this.balanceOf(deal.customer_id) < total) return { ok: false, error: "Не хватает тестовых денег. Пополни тестовый кошелёк." };
    this.ledger.add(deal.customer_id, deal.id, "hold", -total, "Оплата на удержание: цена " + deal.amount + " ₽ + комиссия сервиса " + deal.fee + " ₽");
    this.ledger.add(0, deal.id, "escrow_in", total, "Деньги на удержании");
    return { ok: true };
  }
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
  refund(deal: D, sum?: number) {
    const s = sum ?? deal.amount + deal.fee;
    if (s > 0) { this.ledger.add(0, deal.id, "escrow_out", -s, "Снято с удержания"); this.ledger.add(deal.customer_id, deal.id, "refund", s, "Возврат заказчику"); }
    return s;
  }
}
