import type { Deal } from "./offer";

// In split deals payout can still be the original amount. Only the server
// decision records the actual transfer. Never extrapolate it from a ratio.
export function settledPayout(d: Pick<Deal, "stage" | "amount" | "payout" | "events">) {
  if (d.stage === "paid") return d.payout;
  if (d.stage !== "split") return null;
  const decision = d.events.find(e => e.type === "split")?.note;
  const amount = decision?.match(/исполнителю\s+(\d[\d\s]*)\s*₽/iu)?.[1];
  if (amount) return Number(amount.replace(/\s/g,""));
  return d.payout !== d.amount ? d.payout : null;
}
