# Title Check

A small demo: pay (test mode) to check a YouTube title.

```
Browser ── sign in ──────────────► Firebase Auth
Browser ── POST /api/checkout ───► Next.js on Vercel ── creates ──► Stripe Checkout
Stripe  ── signed webhook ───────► /api/stripe/webhook ── once ───► Trigger.dev task
Task    ── writes report ────────► Firestore ── live update ─────► Browser
```

- The result is produced only after the webhook, never because the browser came back from payment.
- A failed check can be run again without a second payment.
- Each report shows the server timeline and how many repeated webhooks were ignored.
- A repeated webhook does not create a second check: a Firestore transaction plus an idempotency key.
- A user can read only their own checks (`firestore.rules`); only the server writes.
- The server refuses any Stripe key that is not a test key.
- The rules are plain code (`lib/rules.ts`), no AI.

Stripe does not open accounts in Kazakhstan, so the demo runs on a Stripe sandbox created through Vercel.

## Run

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in.
3. In Firebase: enable Google sign-in, create Firestore, publish `firestore.rules`.
4. `npm run dev` and, in a second terminal, `npx trigger.dev@latest dev`.
5. Point a Stripe webhook (`checkout.session.completed`) at `/api/stripe/webhook`.

Checks: `npm test`, `npm run typecheck`, `npm run build`.
