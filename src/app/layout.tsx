import type { Metadata } from "next";
import { SparkleField } from "@/components/sparkle-field";
import "./globals.css";

export const metadata: Metadata = {
  title: "TrustVault — Secure Document Sharing & Auditing Platform",
  description:
    "Enterprise zero-trust document sharing with server-side permission enforcement, immediate revocation, private storage streaming, and tamper-evident audit trails.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <SparkleField />
        {children}
      </body>
    </html>
  );
}
