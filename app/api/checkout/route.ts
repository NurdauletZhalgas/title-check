import { adminAuth, adminDb } from "../../../lib/firebase-admin.ts";
import { checkoutDecision, PAY_WINDOW_MS, PRICE_CENTS, type Check } from "../../../lib/payment.ts";
import { MAX_TITLE } from "../../../lib/rules.ts";
import { stripe } from "../../../lib/stripe.ts";

export async function POST(req: Request) {
  // Who is asking: verified from the Firebase token, never taken from the body.
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const user = token ? await adminAuth().verifyIdToken(token).catch(() => null) : null;
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.replace(/\s+/g, " ").trim() : "";
  if (!title || Array.from(title).length > MAX_TITLE) {
    return Response.json({ error: `Enter a title of 1 to ${MAX_TITLE} characters.` }, { status: 400 });
  }

  // Limits against spam: a double click reuses the open payment, and there is a cap per user.
  const checks = adminDb().collection("checks");
  const mine = (await checks.where("uid", "==", user.uid).get()).docs.map((d) => ({ id: d.id, ...(d.data() as Check) }));
  const now = Date.now();
  const decision = checkoutDecision(mine, title, now);
  if (decision.action === "reuse") return Response.json({ url: decision.url, checkId: decision.id });
  if (decision.action === "refuse") return Response.json({ error: decision.reason }, { status: 429 });

  // The id comes first so Stripe can carry it back in the webhook; the record is
  // written only once Stripe has accepted, so a Stripe error leaves nothing behind.
  const ref = checks.doc();
  const origin = new URL(req.url).origin;
  const session = await stripe()
    .checkout.sessions.create({
      mode: "payment",
      client_reference_id: user.uid,
      metadata: { checkId: ref.id },
      expires_at: Math.floor((now + PAY_WINDOW_MS) / 1000),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: PRICE_CENTS, // the price is set on the server, never by the browser
            product_data: { name: "Title check (test mode)" },
          },
        },
      ],
      success_url: `${origin}/?check=${ref.id}`,
      cancel_url: `${origin}/?check=${ref.id}&canceled=1`,
    })
    .catch((err) => {
      console.error("Stripe checkout failed:", err instanceof Error ? err.message : err);
      return null;
    });
  if (!session?.url) return Response.json({ error: "Payment is unavailable right now." }, { status: 502 });

  const check: Check = {
    uid: user.uid,
    title,
    status: "awaiting_payment",
    createdAt: now,
    stripeSessionId: session.id,
    checkoutUrl: session.url,
  };
  await ref.set(check);
  return Response.json({ url: session.url, checkId: ref.id });
}
