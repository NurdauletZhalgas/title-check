// What a "payment succeeded" webhook does to a check. Pure, so it is easy to test.
import type { Report } from "./rules.ts";

export type Status = "awaiting_payment" | "queued" | "running" | "done" | "error";

export type Check = {
  uid: string;
  title: string;
  status: Status;
  createdAt: number;
  paidAt?: number;
  doneAt?: number;
  stripeSessionId?: string;
  duplicateWebhooks?: number;
  report?: Report;
};

export function applyPayment(
  check: Check,
  now: number,
): { update: Partial<Check>; shouldStart: boolean } {
  if (check.status === "awaiting_payment") {
    return { update: { status: "queued", paidAt: now }, shouldStart: true };
  }
  // A repeat delivery. If the task has not started yet, the first attempt to
  // start it may have failed, so ask again: the idempotency key stops a second run.
  return {
    update: { duplicateWebhooks: (check.duplicateWebhooks ?? 0) + 1 },
    shouldStart: check.status === "queued",
  };
}
