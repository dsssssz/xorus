export const auctionHours = [1, 24, 72, 168] as const;
export const auctionMinimum = 1000;
export const auctionMaximum = 50_000_000;
export const auctionKinds = ["site", "startup"] as const;
export type AuctionKind = typeof auctionKinds[number];
export type AuctionState = "open" | "finished" | "cancelled";

export interface AuctionLot {
  id: number;
  kind: AuctionKind;
  title: string;
  description: string;
  included: string;
  start: number;
  step: number;
  current: number | null;
  next: number | null;
  bids: number;
  endsAt: number;
  state: AuctionState;
  own: boolean;
  myBid: number | null;
  leading: boolean;
}

export interface AuctionList {
  lots: AuctionLot[];
  serverTime: number;
  canTrade: boolean;
  canModerate: boolean;
}
