import Stripe from "stripe";

export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  // This demo must never be able to charge real money.
  if (!key?.startsWith("sk_test_")) throw new Error("A Stripe test key is required");
  return new Stripe(key);
}
