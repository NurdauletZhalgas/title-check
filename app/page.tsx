"use client";

import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useEffect, useState, type FormEvent } from "react";
import { auth, configured, db } from "../lib/firebase-client.ts";
import type { Check, Status } from "../lib/payment.ts";
import { MAX_TITLE } from "../lib/rules.ts";

const LABEL: Record<Status, string> = {
  awaiting_payment: "Not paid",
  queued: "Paid, waiting to start",
  running: "Checking…",
  done: "Done",
  error: "Check failed",
};

type Row = Check & { id: string };

export default function Page() {
  const [user, setUser] = useState<User | null>(null);
  const [checks, setChecks] = useState<Row[]>([]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [returned, setReturned] = useState<{ check: string | null; canceled: boolean }>({
    check: null,
    canceled: false,
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setReturned({ check: params.get("check"), canceled: params.has("canceled") });
    if (configured) return onAuthStateChanged(auth(), setUser);
  }, []);

  useEffect(() => {
    setChecks([]);
    if (!user) return;
    // Live updates: the page changes by itself when the server writes the result.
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
    await signInWithPopup(auth(), new GoogleAuthProvider()).catch(() => setError("Sign-in did not finish."));
  }

  async function pay(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify({ title }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      window.location.assign(data.url);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  // The URL only says which check to highlight. The result comes from the database,
  // and it appears only after Stripe's webhook has reached the server.
  const current = checks.find((c) => c.id === returned.check);
  const history = checks.filter((c) => c.id !== current?.id);

  return (
    <main>
      <h1>Title Check</h1>
      <p className="lead">Check a YouTube title before you publish.</p>
      <p className="test">
        Test mode: no real money. Pay with card <code>4242 4242 4242 4242</code>, any future date, any CVC.
      </p>

      {!configured && <p role="alert">The app is not configured yet.</p>}

      {configured && !user && <button onClick={signIn}>Sign in with Google</button>}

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
              required
            />
            <button disabled={busy || !title.trim()}>{busy ? "Opening payment…" : "Pay $1 (test) and check"}</button>
          </form>
        </>
      )}

      {returned.canceled && <p>Payment canceled. Nothing was charged.</p>}
      {error && <p role="alert">{error}</p>}

      <div aria-live="polite">{current && <CheckCard check={current} />}</div>

      {history.length > 0 && (
        <>
          <h2>Your checks</h2>
          {history.map((c) => (
            <CheckCard key={c.id} check={c} />
          ))}
        </>
      )}
    </main>
  );
}

function CheckCard({ check }: { check: Row }) {
  return (
    <article>
      <h3>{check.title}</h3>
      <p className="status">
        {LABEL[check.status]}
        {check.report && ` · ${check.report.score} of ${check.report.total} passed`}
      </p>
      {check.report && (
        <ul>
          {check.report.findings.map((f) => (
            <li key={f.id}>
              <strong>
                {f.ok ? "✓" : "✗"} {f.label}.
              </strong>{" "}
              {f.note}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
