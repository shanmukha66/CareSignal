import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CareSignal Command Center",
  description: "Emergency handoff assistant powered by Butterbase and Evermind."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="stylesheet" href="/caresignal.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
