import { auctionHours, auctionKinds, auctionMaximum, auctionMinimum, type AuctionList, type AuctionLot } from "../../shared/site-auctions";

export const AUCTION_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS site_auctions (
    id INTEGER PRIMARY KEY, seller_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('site','startup')),
    title TEXT NOT NULL, description TEXT NOT NULL, included TEXT NOT NULL,
    start_price INTEGER NOT NULL, step INTEGER NOT NULL, created_at INTEGER NOT NULL, ends_at INTEGER NOT NULL,
    cancelled_at INTEGER, cancelled_by INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS site_auction_bids (
    id INTEGER PRIMARY KEY, lot_id INTEGER NOT NULL, bidder_id INTEGER NOT NULL,
    amount INTEGER NOT NULL, created_at INTEGER NOT NULL, UNIQUE(lot_id,amount)
  )`,
  "CREATE INDEX IF NOT EXISTS site_auction_seller ON site_auctions(seller_id,ends_at)",
  "CREATE INDEX IF NOT EXISTS site_auction_bidder ON site_auction_bids(bidder_id,lot_id)",
];

type Actor = { id: number; status: string; role: string; demo: number; staff_confirmed?: number };
type SqlValue = string | number | null;
interface AuctionStore {
  q(sql: string, ...values: SqlValue[]): any[];
  one(sql: string, ...values: SqlValue[]): any;
  run(sql: string, ...values: SqlValue[]): number;
  tx<T>(fn: () => T): T;
  restrictedUntil(user: number): number;
  burst(key: string, maximum: number, windowMs: number): void;
}

export class AuctionError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const SELECT_LOT = `SELECT a.*, u.status AS seller_status,
  (SELECT COUNT(*) FROM site_auction_bids b WHERE b.lot_id=a.id) AS bid_count,
  (SELECT amount FROM site_auction_bids b WHERE b.lot_id=a.id ORDER BY amount DESC LIMIT 1) AS highest,
  (SELECT bidder_id FROM site_auction_bids b WHERE b.lot_id=a.id ORDER BY amount DESC LIMIT 1) AS leader,
  (SELECT MAX(amount) FROM site_auction_bids b WHERE b.lot_id=a.id AND b.bidder_id=?) AS my_bid
  FROM site_auctions a JOIN users u ON u.id=a.seller_id`;

export class SiteAuctions {
  constructor(private store: AuctionStore) {}

  private canTrade(actor: Actor | null) {
    return !!actor && !!actor.demo && ["customer", "teen"].includes(actor.role) &&
      actor.status === "active" && !this.store.restrictedUntil(actor.id);
  }

  private lot(row: any, viewer: number, now: number): AuctionLot {
    const state = row.cancelled_at || row.seller_status !== "active" ? "cancelled"
      : row.ends_at <= now ? "finished" : "open";
    const next = row.highest === null ? row.start_price : row.highest + row.step;
    return {
      id: row.id, kind: row.kind, title: row.title, description: row.description, included: row.included,
      start: row.start_price, step: row.step, current: row.highest, next: state === "open" && next <= auctionMaximum ? next : null,
      bids: row.bid_count, endsAt: row.ends_at, state, own: row.seller_id === viewer,
      myBid: row.my_bid, leading: viewer > 0 && row.leader === viewer && state !== "cancelled",
    };
  }

  list(actor: Actor | null, mine: boolean): AuctionList {
    const viewer = actor?.id ?? 0;
    const now = Date.now();
    const rows = mine
      ? this.store.q(SELECT_LOT + ` WHERE a.seller_id=? OR a.id IN (SELECT lot_id FROM site_auction_bids WHERE bidder_id=?)
          ORDER BY a.created_at DESC,a.id DESC LIMIT 100`, viewer, viewer, viewer)
      : this.store.q(SELECT_LOT + ` WHERE a.cancelled_at IS NULL AND u.status='active'
          ORDER BY a.ends_at<=?, CASE WHEN a.ends_at>? THEN a.ends_at END ASC, a.id DESC LIMIT 100`, viewer, now, now);
    return { lots: rows.map(row => this.lot(row, viewer, now)), serverTime: now, canTrade: this.canTrade(actor), canModerate: actor?.role === "moderator" && !!actor.staff_confirmed };
  }

  create(actor: Actor, body: Record<string, unknown>, checkText: (title: string, text: string) => string | null) {
    if (!this.canTrade(actor)) throw new AuctionError(403, "Торги доступны тестовым исполнителям и заказчикам");
    this.store.burst("auction:create:" + actor.id, 6, 3600000);
    const title = this.text(body.title, 5, 80);
    const description = this.text(body.description, 20, 800);
    const included = this.text(body.included, 5, 280);
    const kind = body.kind;
    if (kind !== auctionKinds[0] && kind !== auctionKinds[1]) throw new AuctionError(400, "Выбери тип проекта");
    const start = this.amount(body.start, auctionMinimum, auctionMaximum);
    const step = this.amount(body.step, 100, Math.min(start, 1_000_000));
    const hours = auctionHours.find(value => value === body.hours);
    if (!hours) throw new AuctionError(400, "Выбери срок аукциона");
    const warning = checkText(title, description + "\n" + included);
    if (warning) throw new AuctionError(400, warning);

    return this.store.tx(() => {
      const now = Date.now();
      if (this.store.one("SELECT COUNT(*) AS n FROM site_auctions WHERE seller_id=? AND ends_at>? AND cancelled_at IS NULL", actor.id, now).n >= 6) {
        throw new AuctionError(409, "Можно вести до шести аукционов одновременно");
      }
      const id = this.store.run(`INSERT INTO site_auctions
        (seller_id,kind,title,description,included,start_price,step,created_at,ends_at) VALUES(?,?,?,?,?,?,?,?,?)`,
        actor.id, kind, title, description, included, start, step, now, now + hours * 3600000);
      return { lot: this.lot(this.find(id, actor.id), actor.id, now), serverTime: now };
    });
  }

  change(actor: Actor, id: number, action: "bid" | "cancel", body: Record<string, unknown>) {
    const moderator = actor.role === "moderator" && !!actor.staff_confirmed;
    if (!this.canTrade(actor) && !(moderator && action === "cancel")) {
      throw new AuctionError(403, "У этого аккаунта нет доступа к торгам");
    }
    this.store.burst("auction:action:" + actor.id, 30, 60000);
    return this.store.tx(() => {
      const now = Date.now();
      const row = this.find(id, actor.id);
      const current = this.lot(row, actor.id, now);
      if (action === "bid") {
        if (current.state !== "open" || current.next === null) throw new AuctionError(409, "Ставки больше не принимаются");
        if (current.own) throw new AuctionError(403, "На свой лот ставить нельзя");
        if (current.leading) throw new AuctionError(409, "Твоя ставка уже самая высокая");
        if (body.expected !== current.current) throw new AuctionError(409, "Цена изменилась. Проверь текущую ставку");
        const amount = this.amount(body.amount, current.next, auctionMaximum);
        this.store.run("INSERT INTO site_auction_bids(lot_id,bidder_id,amount,created_at) VALUES(?,?,?,?)", id, actor.id, amount, now);
      } else {
        if (!moderator && !current.own) throw new AuctionError(404, "Лот не найден");
        if (row.cancelled_at || (!moderator && (current.state !== "open" || current.bids))) {
          throw new AuctionError(409, "Отмена доступна до первой ставки");
        }
        this.store.run("UPDATE site_auctions SET cancelled_at=?,cancelled_by=? WHERE id=?", now, actor.id, id);
      }
      return { lot: this.lot(this.find(id, actor.id), actor.id, now), serverTime: now };
    });
  }

  private find(id: number, viewer: number) {
    const row = this.store.one(SELECT_LOT + " WHERE a.id=?", viewer, id);
    if (!row) throw new AuctionError(404, "Лот не найден");
    return row;
  }

  private text(value: unknown, min: number, max: number) {
    const text = typeof value === "string" ? value.trim() : "";
    if (text.length < min || text.length > max) throw new AuctionError(400, "Проверь длину названия, описания и состава передачи");
    return text;
  }

  private amount(value: unknown, minimum: number, maximum: number) {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
      throw new AuctionError(400, "Укажи целую сумму от " + minimum.toLocaleString("ru-RU") + " до " + maximum.toLocaleString("ru-RU") + " ₽");
    }
    return value;
  }
}
