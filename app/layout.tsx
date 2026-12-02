import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Title Check",
  description: "A demo: Google sign-in, Stripe test payment, signed webhook, background job, live report.",
  metadataBase: new URL("https://title-check-mu.vercel.app"),
  openGraph: { title: "Title Check", description: "Pay $1 with a Stripe test card, get a live report. Test mode, no real money." },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
