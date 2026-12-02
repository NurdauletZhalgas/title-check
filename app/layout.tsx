import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "Title Check",
  description: "A demo: Google sign-in, Stripe test payment, background task, live report.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
