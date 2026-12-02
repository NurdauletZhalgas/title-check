// Background task. Runs on Trigger.dev, not on Vercel.
import { task } from "@trigger.dev/sdk";
import { adminDb } from "../lib/firebase-admin.ts";
import { runCheck } from "../lib/run-check.ts";

export const checkTitleTask = task({
  id: "check-title",
  retry: { maxAttempts: 3 },
  run: async ({ checkId }: { checkId: string }) => {
    await runCheck(checkId, "trigger.dev");
  },
  // Called after the last attempt failed.
  onFailure: async ({ payload }) => {
    await adminDb().collection("checks").doc(payload.checkId).update({ status: "error" });
  },
});
