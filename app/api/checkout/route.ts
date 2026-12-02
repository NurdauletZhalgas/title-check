import { adminAuth, adminDb } from "../../../lib/firebase-admin.ts";
import type { Check } from "../../../lib/payment.ts";
import { MAX_TITLE } from "../../../lib/rules.ts";
import { stripe } from "../../../lib/stripe.ts";

const PRICE_CENTS = 100;

export async function POST(req: Request) {
  // Who is asking: verified from the Firebase token, never taken from the body.
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const user = token ? await adminAuth().verifyIdToken(token).catch(() => null) : null;
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title || title.length > MAX_TITLE) {
    return Response.json({ error: `Enter a title of 1 to ${MAX_TITLE} characters.` }, { status: 400 });
  }

  const ref = adminDb().collection("checks").doc();
  const check: Check = { uid: user.uid, title, status: "awaiting_payment", createdAt: Date.now() };
  await ref.set(check);

  const origin = new URL(req.url).origin;
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    client_reference_id: user.uid,
    metadata: { checkId: ref.id },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: PRICE_CENTS, // price is set on the server
          product_data: { name: "Title check (test mode)" },
        },
      },
    ],
    success_url: `${origin}/?check=${ref.id}`,
    cancel_url: `${origin}/?canceled=1`,
  });
  await ref.update({ stripeSessionId: session.id });

  return Response.json({ url: session.url });
}
