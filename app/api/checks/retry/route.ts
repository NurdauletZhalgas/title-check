import { tasks } from "@trigger.dev/sdk";
import { adminAuth, adminDb } from "../../../../lib/firebase-admin.ts";
import { canRetry, type Check } from "../../../../lib/payment.ts";
import type { checkTitleTask } from "../../../../trigger/check-title.ts";

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const user = token ? await adminAuth().verifyIdToken(token).catch(() => null) : null;
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const checkId = typeof body?.checkId === "string" ? body.checkId : "";
  if (!/^[A-Za-z0-9]{1,40}$/.test(checkId)) return Response.json({ error: "Bad request." }, { status: 400 });

  // Only a failed check of this user goes back to the queue, once per click.
  const ref = adminDb().collection("checks").doc(checkId);
  const attempt = await adminDb().runTransaction(async (tx) => {
    const check = (await tx.get(ref)).data() as Check | undefined;
    if (!canRetry(check, user.uid)) return 0;
    const retries = (check.retries ?? 0) + 1;
    tx.update(ref, { status: "queued", retries });
    return retries;
  });
  if (!attempt) return Response.json({ error: "Nothing to retry." }, { status: 409 });

  try {
    await tasks.trigger<typeof checkTitleTask>(
      "check-title",
      { checkId },
      { idempotencyKey: `${checkId}-retry-${attempt}` },
    );
  } catch {
    await ref.update({ status: "error" });
    return Response.json({ error: "Could not start the task." }, { status: 502 });
  }
  return Response.json({ ok: true });
}
