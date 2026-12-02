import { tasks } from "@trigger.dev/sdk";
import type Stripe from "stripe";
import { adminDb } from "../../../../lib/firebase-admin.ts";
import { applyPayment, type Check } from "../../../../lib/payment.ts";
import { stripe } from "../../../../lib/stripe.ts";
import type { checkTitleTask } from "../../../../trigger/check-title.ts";

export async function POST(req: Request) {
  // 1. Prove the message really came from Stripe (needs the raw body).
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(
      await req.text(),
      req.headers.get("stripe-signature") ?? "",
      process.env.STRIPE_WEBHOOK_SECRET ?? "",
    );
  } catch {
    return new Response("Bad signature", { status: 400 });
  }

  if (event.type !== "checkout.session.completed") return new Response("Ignored");
  const session = event.data.object;
  const checkId = session.metadata?.checkId;
  if (!checkId || session.payment_status !== "paid") return new Response("Ignored");

  // 2. Record the payment once. The transaction makes two parallel deliveries safe.
  const ref = adminDb().collection("checks").doc(checkId);
  const shouldStart = await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const check = snap.data() as Check | undefined;
    if (!check || check.stripeSessionId !== session.id) return false;
    const result = applyPayment(check, Date.now());
    tx.update(ref, result.update);
    return result.shouldStart;
  });

  // 3. Start the background task. If this throws, Stripe gets a 500 and retries.
  if (shouldStart) {
    await tasks.trigger<typeof checkTitleTask>("check-title", { checkId }, { idempotencyKey: checkId });
  }
  return new Response("OK");
}
