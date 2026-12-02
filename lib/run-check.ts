// The work itself: check the title and save the report. Used by the Trigger.dev task
// and by the Vercel fallback, so both produce exactly the same result.
import { adminDb } from "./firebase-admin.ts";
import type { Check, Runner } from "./payment.ts";
import { checkTitle } from "./rules.ts";

export async function runCheck(checkId: string, ranOn: Runner): Promise<void> {
  const ref = adminDb().collection("checks").doc(checkId);
  // Claim the check in a transaction: an unpaid or finished check is never run.
  // "running" is allowed so that a retried attempt can finish what a crashed one began.
  const check = await adminDb().runTransaction(async (tx) => {
    const c = (await tx.get(ref)).data() as Check | undefined;
    if (!c || (c.status !== "queued" && c.status !== "running")) return null;
    tx.update(ref, { status: "running", startedAt: Date.now(), ranOn });
    return c;
  });
  if (!check) return;
  await ref.update({ status: "done", report: checkTitle(check.title), doneAt: Date.now() });
}
