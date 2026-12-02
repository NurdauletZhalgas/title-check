// Local only: Stripe cannot reach localhost, so we sign and send the event ourselves.
// Usage: node --env-file=.env.local scripts/send-webhook.mjs [times]
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const secret = process.env.STRIPE_WEBHOOK_SECRET;
if (!secret?.startsWith("whsec_local_")) throw new Error("local webhook secret required");

const { data } = await stripe.checkout.sessions.list({ limit: 10 });
const session = data.find((s) => s.payment_status === "paid" && s.metadata?.checkId);
if (!session) throw new Error("no paid session with a check");

const payload = JSON.stringify({ id: "evt_local", type: "checkout.session.completed", data: { object: session } });
for (let i = 1; i <= Number(process.argv[2] ?? 1); i++) {
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
  const res = await fetch("http://localhost:3000/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": header },
    body: payload,
  });
  console.log(`delivery ${i}: ${res.status} ${await res.text()}`);
}
