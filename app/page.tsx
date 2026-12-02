"use client";

import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { auth, configured, db } from "../lib/firebase-client.ts";
import { isExpired, type Check } from "../lib/payment.ts";
import { checkTitle, MAX_TITLE, type Report } from "../lib/rules.ts";

const REPO = "https://github.com/NurdauletZhalgas/title-check";
const AUTHOR = "https://nurdaulet-zhalgas.vercel.app";

type Row = Check & { id: string };

const STEPS: [string, string][] = [
  ["Sign in", "Google via Firebase Auth"],
  ["Pay $1", "Stripe Checkout, test card"],
  ["Webhook", "Stripe signs it, the server verifies"],
  ["Background job", "Trigger.dev, Vercel as fallback"],
  ["Live report", "Firestore pushes it to the page"],
];

export default function Page() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!configured);
  const [checks, setChecks] = useState<Row[]>([]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [returned, setReturned] = useState<{ check: string | null; canceled: boolean }>({
    check: null,
    canceled: false,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setReturned({ check: params.get("check"), canceled: params.has("canceled") });
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    const stop = configured
      ? onAuthStateChanged(auth(), (u) => {
          setUser(u);
          setAuthReady(true);
        })
      : undefined;
    return () => {
      clearInterval(tick);
      stop?.();
    };
  }, []);

  useEffect(() => {
    setChecks([]);
    if (!user) return;
    // Live updates: the page changes by itself when the server writes the result.
    // The query asks only for this user's checks; Firestore rules refuse anything else.
    return onSnapshot(
      query(collection(db(), "checks"), where("uid", "==", user.uid)),
      (snap) =>
        setChecks(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Check) })).sort((a, b) => b.createdAt - a.createdAt),
        ),
      () => setError("Could not load your checks."),
    );
  }, [user]);

  async function signIn() {
    setError("");
    await signInWithPopup(auth(), new GoogleAuthProvider()).catch((err) => {
      if (err?.code !== "auth/popup-closed-by-user" && err?.code !== "auth/cancelled-popup-request") {
        setError("Sign-in did not finish. If a popup was blocked, allow it and try again.");
      }
    });
  }

  async function call(path: string, body: object) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user!.getIdToken()}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Something went wrong.");
    return data;
  }

  async function pay(e: FormEvent) {
    e.preventDefault();
    if (!user || busy) return;
    setBusy(true);
    setError("");
    try {
      const data = await call("/api/checkout", { title });
      window.location.assign(data.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  async function retry(checkId: string) {
    setError("");
    await call("/api/checks/retry", { checkId }).catch((err) => setError(err.message));
  }

  // The URL only says which check to highlight. The result comes from the database,
  // and it appears only after Stripe's webhook has reached the server.
  const current = checks.find((c) => c.id === returned.check);
  const history = checks.filter((c) => c.id !== current?.id);

  return (
    <main>
      <header>
        <p className="eyebrow">Demo · test mode, no real money</p>
        <h1>Title Check</h1>
        <p className="lead">
          Pay $1 with a Stripe test card and a background job checks your YouTube title. The report appears on the page
          by itself, only after Stripe confirms the payment.
        </p>
      </header>

      <ol className="flow" aria-label="How a paid check works">
        {STEPS.map(([name, how]) => (
          <li key={name}>
            <strong>{name}</strong>
            <span>{how}</span>
          </li>
        ))}
      </ol>

      <section className="panel" aria-labelledby="paid">
        <h2 id="paid">Run a paid check</h2>
        {!configured && <p role="alert">The app is not configured yet.</p>}
        {configured && !user && (
          <>
            <button onClick={signIn} disabled={!authReady}>
              Sign in with Google
            </button>
            <p className="muted small">Your name and email are used only to show you your own checks.</p>
          </>
        )}
        {user && (
          <>
            <p className="who">
              {user.displayName ?? user.email}{" "}
              <button className="link" onClick={() => signOut(auth())}>
                Sign out
              </button>
            </p>
            <form onSubmit={pay}>
              <label htmlFor="title">Video title</label>
              <input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={MAX_TITLE}
                placeholder="I lived in Almaty on $5 a day"
                required
              />
              <button disabled={busy || !title.trim()}>{busy ? "Opening Stripe…" : "Pay $1 (test) and check"}</button>
            </form>
            <p className="card small">
              Test card <code>4242 4242 4242 4242</code>, any future date, any CVC. Nothing is charged.
            </p>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </section>

      <div aria-live="polite">
        {returned.canceled && current?.status === "awaiting_payment" && (
          <p className="muted">Payment canceled. Nothing was charged.</p>
        )}
        {current && <CheckCard check={current} now={now} onRetry={retry} open />}
      </div>

      {history.length > 0 && (
        <section>
          <h2>Your checks</h2>
          {history.map((c) => (
            <CheckCard key={c.id} check={c} now={now} onRetry={retry} />
          ))}
        </section>
      )}

      <Playground />

      <footer>
        <a href={REPO}>Code on GitHub</a> · Built by <a href={AUTHOR}>Nurdaulet Zhalgas</a> with Claude Code
      </footer>
    </main>
  );
}

// Free and instant: the same rules, run in the browser. No payment, no server.
function Playground() {
  const [text, setText] = useState("THIS CRAZY thing will amaze you!!!");
  const report = useMemo(() => checkTitle(text), [text]);
  return (
    <section className="panel" aria-labelledby="free">
      <h2 id="free">Or try the rules free</h2>
      <p className="muted small">Runs in your browser as you type. The paid check runs the same rules on the server.</p>
      <label htmlFor="free-title" className="sr-only">
        Title to try
      </label>
      <input id="free-title" value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_TITLE} />
      {text.trim() && <Findings report={report} />}
    </section>
  );
}

function Findings({ report }: { report: Report }) {
  return (
    <>
      <p className="score">
        {report.score} of {report.total} passed
      </p>
      <ul className="findings">
        {report.findings.map((f) => (
          <li key={f.id} className={f.ok ? "ok" : "bad"}>
            <span aria-hidden="true">{f.ok ? "✓" : "✗"}</span>
            <span>
              <strong>{f.label}.</strong> {f.note}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function statusText(check: Check, now: number): string {
  if (isExpired(check, now)) return "Payment link expired. Nothing was charged.";
  switch (check.status) {
    case "awaiting_payment":
      return "Waiting for payment";
    case "queued":
      return "Paid. Starting the background job…";
    case "running":
      return "Checking…";
    case "done":
      return "Done";
    default:
      return "Check failed";
  }
}

function CheckCard(props: { check: Row; now: number; open?: boolean; onRetry: (id: string) => void }) {
  const { check, now, open, onRetry } = props;
  const waiting = check.status === "awaiting_payment" && !isExpired(check, now);
  const working = check.status === "queued" || check.status === "running";
  return (
    <article className={open ? "check current" : "check"}>
      <h3>{check.title}</h3>
      <p className={`status ${check.status}`}>
        {working && <span className="spinner" aria-hidden="true" />}
        {statusText(check, now)}
      </p>
      {waiting && check.checkoutUrl && (
        <p>
          <a className="button" href={check.checkoutUrl}>
            Finish payment
          </a>
        </p>
      )}
      {check.status === "error" && (
        <p>
          <button onClick={() => onRetry(check.id)}>Run again (no new payment)</button>
        </p>
      )}
      {check.report && <Findings report={check.report} />}
      {check.paidAt && <Timeline check={check} open={open} />}
    </article>
  );
}

// What happened on the server, with the time since the check was created.
function Timeline({ check, open }: { check: Row; open?: boolean }) {
  const ranOn = check.ranOn === "vercel" ? "Vercel (fallback: Trigger.dev unreachable)" : "Trigger.dev";
  const clock = (t: number) =>
    new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const after = (t?: number) => (t && check.paidAt ? `+${((t - check.paidAt) / 1000).toFixed(1)} s` : "not yet");
  const steps: [string, string, boolean][] = [
    ["Sent to Stripe Checkout", clock(check.createdAt), true],
    ["Stripe webhook confirmed payment", check.paidAt ? clock(check.paidAt) : "not yet", Boolean(check.paidAt)],
    [`Job started on ${check.ranOn ? ranOn : "…"}`, after(check.startedAt), Boolean(check.startedAt)],
    ["Report saved to Firestore", after(check.doneAt), Boolean(check.doneAt)],
  ];
  return (
    <details open={open}>
      <summary>Behind the scenes</summary>
      <ol className="timeline">
        {steps.map(([label, when, done]) => (
          <li key={label} className={done ? undefined : "muted"}>
            <span>{label}</span>
            <span>{when}</span>
          </li>
        ))}
      </ol>
      <p className="small muted">
        Repeated webhooks ignored: {check.duplicateWebhooks ?? 0}
        {check.retries ? ` · Reruns: ${check.retries}` : ""}
      </p>
    </details>
  );
}
