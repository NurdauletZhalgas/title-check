import type Stripe from "stripe";
import { adminDb } from "../../../../lib/firebase-admin.ts";
import { applyPayment, type Check } from "../../../../lib/payment.ts";
import { startCheck } from "../../../../lib/start-check.ts";
import { stripe } from "../../../../lib/stripe.ts";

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

  const checks = adminDb().collection("checks");

  // The user left without paying and the payment link ran out.
  if (event.type === "checkout.session.expired") {
    const session = event.data.object;
    const ref = checks.doc(session.metadata?.checkId ?? "-");
    await adminDb().runTransaction(async (tx) => {
      const check = (await tx.get(ref)).data() as Check | undefined;
      if (check?.stripeSessionId === session.id && check.status === "awaiting_payment") {
        tx.update(ref, { status: "expired" });
      }
    });
    return new Response("OK");
  }

  if (event.type !== "checkout.session.completed") return new Response("Ignored");
  const session = event.data.object;
  const checkId = session.metadata?.checkId;
  if (!checkId || session.payment_status !== "paid") return new Response("Ignored");

  // 2. Record the payment once. The transaction makes two parallel deliveries safe.
  const ref = checks.doc(checkId);
  const shouldStart = await adminDb().runTransaction(async (tx) => {
    const check = (await tx.get(ref)).data() as Check | undefined;
    if (!check || check.stripeSessionId !== session.id) return false;
    const result = applyPayment(check, Date.now());
    tx.update(ref, result.update);
    return result.shouldStart;
  });

  // 3. Start the background task (or the fallback). The idempotency key stops a second run.
  if (shouldStart) await startCheck(checkId, checkId);
  return new Response("OK");
}
