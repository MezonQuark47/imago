import { formatEther, getAddress, parseEther } from "viem";
import type { Doubt } from "../market/queries.ts";

/** 1.85, 1,204.5, 0.0021. Never more digits than anyone would read. */
export function coins(amount: bigint): string {
  const value = Number(formatEther(amount));
  if (value === 0) return "0";
  if (value < 0.0001) return "<0.0001";
  return value.toLocaleString("en-US", { maximumFractionDigits: value >= 1000 ? 1 : value >= 10 ? 2 : value >= 0.1 ? 3 : 4 });
}

/** The same number the way it goes into a field. */
export const typed = (amount: bigint) => coins(amount).replaceAll(",", "");

export function readCoins(text: string): bigint | undefined {
  const clean = text.trim().replace(",", ".");
  if (!/^\d*\.?\d*$/.test(clean) || !/\d/.test(clean)) return undefined;
  const value = parseEther(clean as `${number}`);
  return value > 0n && value < 2n ** 96n ? value : undefined;
}

export const short = (address: string) => {
  const full = getAddress(address);
  return `${full.slice(0, 6)}…${full.slice(-4)}`;
};

export function ago(time: number, now: number): string {
  const s = Math.max(0, now - time);
  if (s < 50) return "just now";
  if (s < 3000) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 79_200) return `${Math.max(1, Math.round(s / 3600))} h ago`;
  const days = Math.max(1, Math.round(s / 86_400));
  if (days < 14) return days === 1 ? "yesterday" : `${days} days ago`;
  return new Date(time * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: days > 300 ? "numeric" : undefined });
}

export function left(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const two = (n: number) => String(n).padStart(2, "0");
  if (s >= 2 * 86_400) return `${Math.round(s / 86_400)} days`;
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

/** 10 minutes, 24 hours, 3 days. */
export const span = (seconds: number) =>
  seconds < 3600 ? many(Math.round(seconds / 60), "minute") : seconds < 129_600 ? many(Math.round(seconds / 3600), "hour") : many(Math.round(seconds / 86_400), "day");

const DATE = { day: "numeric", month: "long" } as const;
export const hourOf = (time: number) => new Date(time * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** Today at 18:00, tomorrow at 09:30, 3 January at 12:00. */
export function moment(time: number, now: number): string {
  const days = Math.round((dayOf(time) - dayOf(now)) / 86_400);
  return `${days === 0 ? "today" : days === 1 ? "tomorrow" : new Date(time * 1000).toLocaleDateString("en-GB", DATE)} at ${hourOf(time)}`;
}

/** "18", "18:30" or "1830" as seconds after midnight. */
export function readHour(text: string): number | undefined {
  const [, h, m = "0"] = /^\s*(\d{1,2})(?:[:.\s]?(\d{2}))?\s*$/.exec(text) ?? [];
  return h === undefined || Number(h) > 23 || Number(m) > 59 ? undefined : Number(h) * 3600 + Number(m) * 60;
}

export const when = (time: number) => new Date(time * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const day = (time: number) => new Date(time * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Midnight before a moment, where the reader lives. */
export const dayOf = (time: number) => new Date(time * 1000).setHours(0, 0, 0, 0) / 1000;

export function dayName(midnight: number, now: number): string {
  const days = Math.round((dayOf(now) - midnight) / 86_400);
  if (days < 2) return days === 1 ? "Yesterday" : "Today";
  return new Date(midnight * 1000 + 43_200_000).toLocaleDateString("en-GB", DATE);
}

export const tooCheap = (price: bigint, { why, than }: Doubt) =>
  why === "offer" ? `Somebody already offers ${coins(than)} AGLS for it.` : `This is ${percent(1 - Number((price * 1000n) / than) / 1000)} under the floor of ${coins(than)} AGLS.`;
export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
export const percent = (part: number) => `${part >= 0.1 || part === 0 ? Math.round(part * 100) : Math.round(part * 1000) / 10}%`;
