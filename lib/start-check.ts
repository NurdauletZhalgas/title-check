// Server only. Hand a paid check to the background queue; if the queue is unreachable,
// run it here so a paying user is never left waiting. The report says where it ran.
import { tasks } from "@trigger.dev/sdk";
import type { checkTitleTask } from "../trigger/check-title.ts";
import { adminDb } from "./firebase-admin.ts";
import type { Runner } from "./payment.ts";
import { runCheck } from "./run-check.ts";

export async function startCheck(checkId: string, idempotencyKey: string): Promise<Runner | "failed"> {
  try {
    await tasks.trigger<typeof checkTitleTask>("check-title", { checkId }, { idempotencyKey });
    return "trigger.dev";
  } catch (err) {
    console.error("Trigger.dev unavailable, running the check on Vercel:", err instanceof Error ? err.message : err);
  }
  try {
    await runCheck(checkId, "vercel");
    return "vercel";
  } catch (err) {
    console.error("Fallback run failed:", err instanceof Error ? err.message : err);
    // The user sees "Check failed" and a button to run it again without paying.
    await adminDb().collection("checks").doc(checkId).update({ status: "error" }).catch(() => {});
    return "failed";
  }
}
