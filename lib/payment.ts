// What payments and webhooks do to a check. Pure functions, so they are easy to test.
import type { Report } from "./rules.ts";

export type Status = "awaiting_payment" | "expired" | "queued" | "running" | "done" | "error";
export type Runner = "trigger.dev" | "vercel";

export type Check = {
  uid: string;
  title: string;
  status: Status;
  createdAt: number;
  stripeSessionId?: string;
  checkoutUrl?: string; // the user's own payment link, so they can finish paying later
  paidAt?: number; // when the webhook arrived
  startedAt?: number;
  ranOn?: Runner; // Trigger.dev, or Vercel when Trigger.dev was unreachable
  retries?: number;
  doneAt?: number;
  duplicateWebhooks?: number;
  report?: Report;
};

export const PRICE_CENTS = 100;
export const PAY_WINDOW_MS = 35 * 60 * 1000; // Stripe allows 30 min to 24 h; a margin for clock skew
export const MAX_OPEN_PAYMENTS = 3;
export const MAX_CHECKS_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

// An unpaid check whose payment link has run out. Shown as expired even if
// Stripe's "expired" webhook has not arrived yet.
export function isExpired(check: Check, now: number): boolean {
  return check.status === "expired" || (check.status === "awaiting_payment" && now - check.createdAt > PAY_WINDOW_MS);
}

// Before a new payment: reuse an open one for the same title, or refuse when a user creates too many.
export function checkoutDecision(
  mine: (Check & { id: string })[],
  title: string,
  now: number,
): { action: "reuse"; id: string; url: string } | { action: "refuse"; reason: string } | { action: "create" } {
  const open = mine.filter((c) => c.status === "awaiting_payment" && !isExpired(c, now));
  // Reuse only a link with time left on it.
  const same = open.find((c) => c.title === title && c.checkoutUrl && now - c.createdAt < PAY_WINDOW_MS - 10 * 60 * 1000);
  if (same?.checkoutUrl) return { action: "reuse", id: same.id, url: same.checkoutUrl };
  if (open.length >= MAX_OPEN_PAYMENTS) {
    return { action: "refuse", reason: "Finish one of your open payments first, or wait about half an hour." };
  }
  if (mine.filter((c) => now - c.createdAt < DAY_MS).length >= MAX_CHECKS_PER_DAY) {
    return { action: "refuse", reason: `Demo limit: ${MAX_CHECKS_PER_DAY} checks a day.` };
  }
  return { action: "create" };
}

export function applyPayment(
  check: Check,
  now: number,
): { update: Partial<Check>; shouldStart: boolean } {
  // "expired" too: if Stripe says it was paid, it was paid.
  if (check.status === "awaiting_payment" || check.status === "expired") {
    return { update: { status: "queued", paidAt: now }, shouldStart: true };
  }
  // A repeat delivery. If the task has not started yet, the first attempt to
  // start it may have failed, so ask again: the idempotency key stops a second run.
  return {
    update: { duplicateWebhooks: (check.duplicateWebhooks ?? 0) + 1 },
    shouldStart: check.status === "queued",
  };
}

// A failed check can be run again by its owner without paying twice.
export function canRetry(check: Check | undefined, uid: string): check is Check {
  return check?.uid === uid && check.status === "error";
}
