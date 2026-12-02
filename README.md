# Title Check

**Live demo: https://title-check-mu.vercel.app** · test mode, no real money

Pay $1 with a Stripe test card and a background job checks a YouTube title. The report appears on the page by itself, and only after Stripe's webhook confirms the payment.

It is a small app, built to show one full payment pipeline end to end: sign-in, checkout, a signed webhook, a background job, live updates.

![Home page](docs/home.jpg)

## How it works

```mermaid
sequenceDiagram
    participant B as Browser
    participant V as Next.js on Vercel
    participant S as Stripe
    participant T as Trigger.dev
    participant F as Firestore
    B->>V: POST /api/checkout (Firebase ID token, title)
    V->>S: create Checkout session (price set on server)
    V->>F: check = awaiting_payment
    B->>S: pays with test card 4242…
    S->>V: webhook checkout.session.completed (signed)
    V->>F: transaction: awaiting_payment → queued (once)
    V->>T: trigger "check-title" (idempotency key = check id)
    T->>F: running → done + report
    F-->>B: onSnapshot: the report appears live
```

If Trigger.dev cannot be reached, the webhook runs the same code on Vercel instead, and the report says so. A paying user never waits forever.

![Report with the server timeline](docs/report.jpg)

## What is checked

| Concern | How |
| --- | --- |
| Result only after payment | The page never trusts the return URL. The status changes only when the signed webhook arrives. |
| Forged webhook | `stripe.webhooks.constructEvent` verifies the signature on the raw body; anything else gets 400. |
| Repeated webhook | A Firestore transaction moves a check out of `awaiting_payment` once; repeats are counted and ignored. Trigger.dev also gets an idempotency key. |
| Other users' data | Firestore rules: a user reads only checks with their own `uid`; nobody writes from the browser. API routes take the user from the verified Firebase token, never from the body. |
| Spam | A double click reuses the open payment; at most 3 open payments and 20 checks a day per user. |
| Abandoned payment | Links expire after 35 minutes (`checkout.session.expired` webhook), and the page offers "Finish payment" until then. |
| Failed job | After 3 attempts the check becomes `error`; the owner can run it again without paying twice. |
| Real money | The server refuses any Stripe key that is not `sk_test_`. |

The title rules are plain code in [`lib/rules.ts`](lib/rules.ts): length, what fits on a phone, vague words, shouting, specifics. No AI. The same rules run free in the browser on the home page.

## Honest notes

- **Test mode only.** Stripe does not open accounts in Kazakhstan, so the demo runs on a Stripe sandbox created through the Vercel Marketplace. Use card `4242 4242 4242 4242`.
- **Trigger.dev in production.** The task is written and runs with `trigger.dev dev`. Deploying it to Trigger.dev's cloud needs a payment card on their side, which I did not add, so on the live site the Vercel fallback does the work. The timeline under each report shows which one ran.
- **Who wrote the code.** I designed the app and directed the work; the code was written with Claude Code. I can walk through every part of it.

## Run locally

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in (Stripe test keys, Firebase web config and service account, Trigger.dev key).
3. Firebase: enable Google sign-in, create Firestore, publish [`firestore.rules`](firestore.rules).
4. `npm run dev`, and in a second terminal `npx trigger.dev@4.9.1 dev`.
5. Stripe cannot reach localhost, so after paying run `node --env-file=.env.local scripts/send-webhook.mjs 3` (sends the paid event three times: one run, two ignored). Use a `whsec_local_…` secret for this.

Checks: `npm test` (8 tests: rules, forged signature, repeated webhook, spam limits, expiry, retry), `npm run typecheck`, `npm run build`.

## Files

- `app/page.tsx`: the page (sign-in, payment, live report, free preview)
- `app/api/checkout`: creates the Stripe Checkout session
- `app/api/stripe/webhook`: verifies, records the payment once, starts the job
- `app/api/checks/retry`: reruns a failed check for its owner
- `trigger/check-title.ts`: the Trigger.dev task
- `lib/`: rules, payment logic (pure, tested), Firebase and Stripe clients

Built by [Nurdaulet Zhalgas](https://nurdaulet-zhalgas.vercel.app) with Claude Code.
