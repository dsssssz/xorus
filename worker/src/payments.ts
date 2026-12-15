// Платёжный провайдер за интерфейсом. Сейчас — только тестовые деньги.
// Настоящий провайдер (ЮKassa «Безопасная сделка» или Т-Банк) подключается позже
// реализацией этого же интерфейса, без изменения логики сделок.
//
// Модель денег (решение Маги, 15.12.2026):
//  • заказчик платит цену + комиссию сервиса 5% сверху (fee = round(price × 0.05));
//  • исполнитель получает цену целиком;
//  • при выводе исполнитель платит 3%, но не больше 50 ₽; минимальный вывод 100 ₽.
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
  /** Возврат заказчику: по умолчанию всё, что он внёс (цена + комиссия) */
  refund(deal: D, sum?: number): number;
}
export const FEE_RATE = 0.05;
export const WITHDRAW_RATE = 0.03; export const WITHDRAW_CAP = 50; export const WITHDRAW_MIN = 100;
export function feeOf(amount: number) { return Math.round(amount * FEE_RATE); }
export function totalOf(amount: number) { return amount + feeOf(amount); }
export function withdrawFeeOf(amount: number) { return Math.min(WITHDRAW_CAP, Math.round(amount * WITHDRAW_RATE)); }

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
    const fee = part === 1 ? deal.fee : feeOf(gross);
    this.ledger.add(0, deal.id, "escrow_out", -(gross + fee), "Снято с удержания");
    this.ledger.add(deal.teen_id, deal.id, "release", gross, "Выплата за сделку");
    if (fee) this.ledger.add(-1, deal.id, "fee", fee, "Комиссия сервиса 5% (оплатил заказчик)");
    return { payout: gross, fee };
  }
  refund(deal: D, sum?: number) {
    const s = sum ?? deal.amount + deal.fee;
    if (s > 0) { this.ledger.add(0, deal.id, "escrow_out", -s, "Снято с удержания"); this.ledger.add(deal.customer_id, deal.id, "refund", s, "Возврат заказчику"); }
    return s;
  }
}
