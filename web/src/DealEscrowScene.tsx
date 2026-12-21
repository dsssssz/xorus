import {SilverSeal} from "./SilverSeal";
import { useEffect, useLayoutEffect, useState } from "react";
import { studioTilt, useStudioDialog } from "./studio";
import { CARD_SKINS, useCardSkin } from "./cardSkins";
import { Lock, type Deal } from "./offer";
import { rub } from "./ui";
import { XorusCardVisual } from "./XorusWalletCard";
import "./wallet-cards.css";
import "./deal-escrow.css";

const reviewMs = 72 * 3600_000;
const steps = ["Сейф (эскроу)", "В работе", "Проверка (72ч)", "На карту XORUS"];
const stages: Record<string, [number, string]> = {
  accepted: [0, "Ожидаем внесения"],
  held: [1, "Деньги в сейфе"],
  delivered: [2, "На проверке"],
  dispute: [2, "Идёт спор"],
  paid: [4, "Выплачено"],
  split: [4, "Частичная выплата"],
  refunded: [3, "Средства возвращены"],
  cancelled: [0, "Сделка отменена"],
};

function ReviewClock({ deadline, nowMs }: { deadline: number; nowMs: number }) {
  const [now, setNow] = useState(nowMs);
  useEffect(() => {
    const start = Date.now();
    setNow(nowMs);
    const timer = window.setInterval(() => {
      const current = nowMs + (Date.now() - start);
      setNow(current);
      if (current >= deadline) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, nowMs]);

  const left = Math.max(0, Math.min(reviewMs, deadline - now));
  const seconds = Math.ceil(left / 1000);
  const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, "0")).join(":");
  return (
    <div className="vault-clock">
      <div>До автоприёмки <strong className="num" role="timer">{time}</strong></div>
      <div className="vault-track"><span style={{ transform: `scaleX(${1 - left / reviewMs})` }} /></div>
    </div>
  );
}

export function DealEscrowTracker(props: {
  deal: Deal;
  total: number;
  payout: number;
  fee: number;
  feePct: number;
  deliveredAt: number | null;
  nowMs: number;
  onReplayVault?: () => void;
  onReplayPayout?: () => void;
}) {
  const { deal, total, payout, fee, feePct, deliveredAt, nowMs, onReplayPayout } = props;
  const [skinId] = useCardSkin();
  const { stage } = deal;
  const [done, status] = stages[stage] ?? [0, "Ожидание"];
  const paid = done === 4;
  const active = stage === "cancelled" || stage === "refunded" ? -1 : done;
  const delivery = deliveredAt ?? deal.deliveredAt;
  const deadline = deal.autoAcceptAt ?? (delivery == null ? null : delivery + reviewMs);
  const settlement = paid || stage === "refunded" ? deal.settlement : null;

  return (
    <section className="card deal-vault" aria-label="Сейф сделки">
      <div className="vault-head">
        <span className="vault-badge" role="status">
          <Lock open={done === 0 || done >= 3} s={16} />{status}
        </span>
        <span>Сейф-сделка · 72 ч на проверку</span>
      </div>
      <dl className="vault-amounts num">
        <div><dt>Сумма сделки</dt><dd>{rub(total)}</dd></div>
        <div><dt>Исполнителю</dt><dd>{rub(settlement?.paid ?? payout)}</dd></div>
        <div><dt>Комиссия сервиса · {feePct}%</dt><dd>{rub(settlement?.fee ?? fee)}</dd></div>
        {!!settlement?.refunded && <div><dt>Возврат заказчику</dt><dd>{rub(settlement.refunded)}</dd></div>}
      </dl>
      <div className="vault-path">
        <div className="vault-track"><span style={{ transform: `scaleX(${Math.min(done, 3) / 3})` }} /></div>
        <ol>
          {steps.map((label, i) => (
            <li key={label} data-done={i < done} aria-current={i === active ? "step" : undefined}>
              <span className="num" aria-hidden="true">{i < done ?
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5L19 7"/></svg>
                : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      </div>
      {stage === "delivered" && deadline != null && <ReviewClock deadline={deadline} nowMs={nowMs} />}
      {stage === "held" && props.onReplayVault && (
        <div className="vault-receipt">
          <button type="button" className="btn" onClick={props.onReplayVault}><Lock s={16}/>Показать сейф</button>
        </div>
      )}
      {paid && (
        <div className="vault-receipt">
          <span>Зачислено на карту XORUS · {CARD_SKINS[skinId].name}</span>
          {onReplayPayout && <button type="button" className="btn" onClick={onReplayPayout}>Показать на карте</button>}
        </div>
      )}
    </section>
  );
}

type PayoutProps = {
  open: boolean;
  onClose: () => void;
  payoutAmount: number;
  currentBalance: number;
  holderName: string;
  dealId: number;
  dealTitle: string;
};

export function DealPayoutOverlay(props: PayoutProps) {
  return props.open ? <PayoutScene key={props.dealId} {...props} /> : null;
}

function PayoutScene({ onClose, payoutAmount, currentBalance, holderName, dealId, dealTitle }: PayoutProps) {
  const dialog = useStudioDialog();
  const [skinId] = useCardSkin();
  const skin = CARD_SKINS[skinId];
  const initial = Math.max(0, currentBalance - payoutAmount);
  const balance = useAmount(initial, currentBalance, 1100, 280);
  const serial = String(dealId).padStart(4, "0");

  return (
    <dialog ref={dialog} className="deal-payout" aria-label={`Зачислено ${rub(payoutAmount)}`}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="payout-scene">
        <strong className="payout-credit num">+ {rub(payoutAmount)}</strong>
        <div className="payout-stage" role="img" aria-label={`Карта XORUS ${skin.name}, баланс ${rub(currentBalance)}`}
          {...studioTilt}>
          <div className="payout-card">
            <XorusCardVisual skin={skin} variant="wallet" primaryValue={rub(balance)}
              isLongValue={currentBalance >= 1_000_000} secondaryLine={holderName}
              ribbonTop="SAFE DEAL" ribbonBottom="72H" serial={serial}
              backStats={[
                { strong: rub(currentBalance), label: "доступно" },
                { strong: rub(payoutAmount), label: "зачислено" },
                { strong: serial, label: "сделка" },
              ]} />
          </div>
        </div>
        <div className="payout-reference">
          <div className="eyebrow">XORUS · {skin.name}</div>
          Сделка № {serial} · {dealTitle}
        </div>
        <button type="button" className="btn" onClick={onClose}>Продолжить</button>
      </div>
    </dialog>
  );
}

function useAmount(initial: number, currentBalance: number, duration: number, delay = 0) {
  const [balance, setBalance] = useState(initial);
  useLayoutEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      setBalance(currentBalance);
    };
    if (motion.matches) return finish();
    setBalance(initial);
    const start = performance.now() + delay;
    function tick(now: number) {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) return finish();
      setBalance(Math.round(currentBalance - (currentBalance - initial) * (1 - t) ** 3));
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    motion.addEventListener("change", finish);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", finish);
    };
  }, [initial, currentBalance, duration, delay]);

  return balance;
}

type VaultProps = {
  open: boolean;
  onClose: () => void;
  lockedAmount: number;
  dealAmount?: number;
  feeAmount: number;
  feePct: number;
  holderName: string;
  dealId: number;
  dealTitle: string;
  testMode?: boolean;
};

export function DealVaultLockOverlay(props: VaultProps) {
  return props.open ? <VaultScene key={props.dealId} {...props} /> : null;
}

function FrozenAmount({ total }: { total: number }) {
  return <strong className="num">{rub(useAmount(0, total, 950))}</strong>;
}

function VaultScene({ onClose, lockedAmount, dealAmount, feeAmount, feePct, holderName, dealId, dealTitle, testMode }: VaultProps) {
  const dialog = useStudioDialog();
  const [skinId] = useCardSkin();
  const serial = String(dealId).padStart(4, "0");
  return (
    <dialog ref={dialog} className="deal-vault-lock" aria-label={`В сейфе ${rub(lockedAmount)}`}
      onCancel={e => { e.preventDefault(); onClose(); }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="payout-scene">
        <div className="vault-protected"><SilverSeal dome/><b>Деньги на удержании</b></div>
        <div className="payout-stage" {...studioTilt}>
          <div className="payout-card">
            <XorusCardVisual skin={CARD_SKINS[skinId]} variant="wallet" primaryValue={`− ${rub(lockedAmount)}`}
              isLongValue={lockedAmount >= 100000} secondaryLine={holderName}
              ribbonTop="ESCROW" ribbonBottom="72H" serial={serial} backStats={[{ strong: rub(lockedAmount), label: "в сейфе" }, { strong: rub(feeAmount), label: "комиссия" }, { strong: serial, label: "сделка" }]} />
          </div>
        </div>
        <svg className="lock-transfer" width="12" height="44" viewBox="0 0 12 44" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path opacity=".2" d="M6 1v42"/><path d="M6 1v42"/>
        </svg>
        <div className="lock-safe">
          <div><Lock s={26}/>Сейф XORUS</div>
          <FrozenAmount total={lockedAmount}/>
          <span>Сумма сделки · {rub(dealAmount ?? lockedAmount-feeAmount)} + комиссия {feePct}% · {rub(feeAmount)}</span>
          {testMode && <small>Тестовый режим</small>}
        </div>
        <div className="payout-reference"><div className="eyebrow">Сделка №{serial}</div>{dealTitle}</div>
        <button type="button" className="btn" onClick={onClose}>Готово</button>
      </div>
    </dialog>
  );
}
