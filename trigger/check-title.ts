// Background task. Runs on Trigger.dev, not on Vercel.
import { task } from "@trigger.dev/sdk";
import { adminDb } from "../lib/firebase-admin.ts";
import type { Check } from "../lib/payment.ts";
import { checkTitle } from "../lib/rules.ts";

const doc = (id: string) => adminDb().collection("checks").doc(id);

export const checkTitleTask = task({
  id: "check-title",
  retry: { maxAttempts: 3 },
  run: async ({ checkId }: { checkId: string }) => {
    const check = (await doc(checkId).get()).data() as Check | undefined;
    if (!check || check.status === "awaiting_payment" || check.status === "done") return;
    await doc(checkId).update({ status: "running", startedAt: Date.now() });
    await doc(checkId).update({ status: "done", report: checkTitle(check.title), doneAt: Date.now() });
  },
  // Called after the last attempt failed.
  onFailure: async ({ payload }) => {
    await doc(payload.checkId).update({ status: "error" });
  },
});
