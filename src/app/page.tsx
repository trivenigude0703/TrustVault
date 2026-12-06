import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileLock2,
  History,
  Lock,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function LandingPage() {
  const guarantees = [
    {
      code: "G1",
      title: "Private by Default",
      description:
        "Every upload is stored in a private vault with UUID object paths. Zero public URLs; unauthorized requests fail closed.",
      icon: Lock,
    },
    {
      code: "G2",
      title: "Immediate Revocation",
      description:
        "Revoking access updates live database state transactionally. Every subsequent view or download fails immediately.",
      icon: Zap,
    },
    {
      code: "G3",
      title: "Granular Permissions",
      description:
        "Enforce VIEW vs DOWNLOAD strictly on server streaming endpoints—never via hidden UI buttons or client tokens.",
      icon: FileLock2,
    },
    {
      code: "G4",
      title: "Owner-Only Control",
      description:
        "Only document owners and authorized administrators can share, revoke, or delete protected records.",
      icon: ShieldCheck,
    },
    {
      code: "G5",
      title: "Tamper-Evident Audit",
      description:
        "Append-only database triggers and HMAC-SHA256 hash chaining detect any alteration across the entire audit log.",
      icon: History,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Lock className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-white">TrustVault</span>
          </div>
          <div className="flex items-center gap-3">
            <Button asChild variant="ghost" className="text-slate-300 hover:bg-slate-900 hover:text-white">
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild variant="accent">
              <Link href="/signup">Create Account</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
        <div className="max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-blue-500/30 bg-blue-500/10 px-3.5 py-1 text-xs font-medium text-blue-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero-Trust Server-Enforced Document Vault
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Confidential document sharing with{" "}
            <span className="text-blue-400">verifiable security guarantees</span>.
          </h1>
          <p className="text-lg leading-relaxed text-slate-300">
            TrustVault keeps every uploaded file in private storage, authorizes every view and
            download against live database permissions, revokes access instantaneously, and records
            a cryptographically chained audit trail.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button asChild size="lg" variant="accent">
              <Link href="/signup">
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800 hover:text-white"
            >
              <Link href="/login">Sign in to Workspace</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Security Guarantees Section */}
      <section className="bg-slate-50 py-20 text-slate-900">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-12 max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Built around five hard security gates (G1–G5)
            </h2>
            <p className="mt-2 text-slate-600">
              Every access decision is evaluated server-side using authenticated identity and
              current PostgreSQL state—never client state or cached links.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {guarantees.map((item) => {
              const Icon = item.icon;
              return (
                <Card key={item.code} className="border-slate-200">
                  <CardHeader>
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-blue-400">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="rounded-md bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-blue-700">
                        {item.code}
                      </span>
                    </div>
                    <CardTitle>{item.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm leading-relaxed text-slate-600">{item.description}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold text-slate-900">
                  Defense-in-Depth Architecture
                </p>
                <p className="text-sm text-slate-600">
                  PostgreSQL Row Level Security, server-side byte streaming, magic-byte upload
                  validation, and immutable audit triggers.
                </p>
              </div>
            </div>
            <Button asChild variant="default">
              <Link href="/signup">Open Your Vault</Link>
            </Button>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800 bg-slate-950 py-8 text-center text-xs text-slate-400">
        TrustVault — Secure Document Sharing &amp; Auditing Platform
      </footer>
    </div>
  );
}
