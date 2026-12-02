import assert from "node:assert/strict";
import { test } from "node:test";
import Stripe from "stripe";
import { applyPayment, canRetry, type Check } from "../lib/payment.ts";
import { checkTitle } from "../lib/rules.ts";

const failed = (title: string) => checkTitle(title).findings.filter((f) => !f.ok).map((f) => f.id);

test("a short specific title passes every rule", () => {
  assert.deepEqual(failed("I lived in Almaty on $5 a day"), []);
});

test("a shouting, vague, long title is caught", () => {
  assert.deepEqual(failed("THIS CRAZY VIDEO is the most amazing thing you will ever see today!!!"), [
    "length", "phone", "vague", "shouting", "specific",
  ]);
});

test("a repeated webhook does not start a second check", () => {
  let check: Check = { uid: "u", title: "t", status: "awaiting_payment", createdAt: 0 };
  const first = applyPayment(check, 1);
  assert.equal(first.shouldStart, true);
  check = { ...check, ...first.update, status: "done" };

  const second = applyPayment(check, 2);
  assert.equal(second.shouldStart, false);
  assert.deepEqual(second.update, { duplicateWebhooks: 1 });
});

test("a forged webhook signature is rejected", () => {
  const stripe = new Stripe("sk_test_dummy");
  const body = JSON.stringify({ type: "checkout.session.completed" });
  const header = stripe.webhooks.generateTestHeaderString({ payload: body, secret: "whsec_wrong" });
  assert.throws(() => stripe.webhooks.constructEvent(body, header, "whsec_right"));
});

test("only the owner can rerun, and only a failed check", () => {
  const check: Check = { uid: "me", title: "t", status: "error", createdAt: 0 };
  assert.equal(canRetry(check, "me"), true);
  assert.equal(canRetry(check, "someone else"), false);
  assert.equal(canRetry({ ...check, status: "done" }, "me"), false);
  assert.equal(canRetry({ ...check, status: "awaiting_payment" }, "me"), false);
});
