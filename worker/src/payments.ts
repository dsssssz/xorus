// Платёжный провайдер за интерфейсом. Сейчас — только тестовые деньги.
// Настоящий провайдер (ЮKassa «Безопасная сделка» или Т-Банк) подключается позже
// реализацией этого же интерфейса, без изменения логики сделок.
export interface LedgerWriter {
  add(userId: number, dealId: number | null, type: string, amount: number, note: string): void;
}
export interface PaymentProvider {
  readonly mode: "test" | "live";
  /** Деньги заказчика уходят на удержание по сделке */
  hold(deal: { id: number; customer_id: number; amount: number }): { ok: boolean; error?: string };
  /** Выплата исполнителю за вычетом комиссии */
  release(deal: { id: number; teen_id: number; amount: number }, part?: number): { payout: number; fee: number };
  /** Возврат заказчику */
  refund(deal: { id: number; customer_id: number; amount: number }, part?: number, exact?: number): number;
}
export const FEE_RATE = 0.05;
export function feeOf(amount: number) { return Math.round(amount * FEE_RATE); }

export class TestMoneyProvider implements PaymentProvider {
  readonly mode = "test" as const;
  constructor(private ledger: LedgerWriter, private balanceOf: (userId: number) => number) {}
  hold(deal: { id: number; customer_id: number; amount: number }) {
    if (this.balanceOf(deal.customer_id) < deal.amount) return { ok: false, error: "Не хватает тестовых денег. Пополни тестовый кошелёк." };
    this.ledger.add(deal.customer_id, deal.id, "hold", -deal.amount, "Оплата на удержание");
    this.ledger.add(0, deal.id, "escrow_in", deal.amount, "Деньги на удержании");
    return { ok: true };
  }
  release(deal: { id: number; teen_id: number; amount: number }, part = 1) {
    const gross = Math.round(deal.amount * part);
    const fee = feeOf(gross);
    const payout = gross - fee;
    this.ledger.add(0, deal.id, "escrow_out", -gross, "Снято с удержания");
    this.ledger.add(deal.teen_id, deal.id, "release", payout, "Выплата за сделку");
    this.ledger.add(-1, deal.id, "fee", fee, "Комиссия XORUS 5%");
    return { payout, fee };
  }
  refund(deal: { id: number; customer_id: number; amount: number }, part = 1, exact?: number) {
    const sum = exact ?? Math.round(deal.amount * part);
    this.ledger.add(0, deal.id, "escrow_out", -sum, "Снято с удержания");
    this.ledger.add(deal.customer_id, deal.id, "refund", sum, "Возврат заказчику");
    return sum;
  }
}
