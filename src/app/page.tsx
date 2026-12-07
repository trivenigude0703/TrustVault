import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileLock2,
  History,
  Lock,
  ShieldCheck,
  Terminal,
  Zap,
} from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

export default function LandingPage() {
  const pipelineStages = [
    { step: "01", label: "requireAuthenticatedUser()", detail: "Verify HttpOnly session cookie against DB", status: "PASS" },
    { step: "02", label: "getDocumentForUser()", detail: "Query live ownership or ACTIVE share row", status: "LIVE" },
    { step: "03", label: "authorizeDocumentDownload()", detail: "Reject VIEW-only grants with HTTP 403", status: "STRICT" },
    { step: "04", label: "Private Vault Stream", detail: "Stream UUID blob with nosniff & no-store", status: "PRIVATE" },
    { step: "05", label: "recordAuditEvent()", detail: "Append HMAC-SHA256 chained log atomically", status: "LOCKED" },
  ];

  const guarantees = [
    {
      num: "01",
      code: "G1",
      title: "Private by Default",
      description:
        "Uploads are inspected by binary magic bytes, assigned random UUID paths in a private bucket, and return 404 to uninvited callers.",
      icon: Lock,
    },
    {
      num: "02",
      code: "G2",
      title: "Immediate Revocation",
      description:
        "Zero signed share tokens. Revoking access updates PostgreSQL transactionally so every subsequent request fails immediately.",
      icon: Zap,
    },
    {
      num: "03",
      code: "G3",
      title: "Permission Boundaries",
      description:
        "VIEW grants inline streaming only and blocks the download endpoint with 403. DOWNLOAD permits attachment retrieval.",
      icon: FileLock2,
    },
    {
      num: "04",
      code: "G4",
      title: "Owner-Only Control",
      description:
        "Recipients cannot share, revoke, delete, or escalate privileges. Profile updates strictly reject client-supplied role fields.",
      icon: ShieldCheck,
    },
    {
      num: "05",
      code: "G5",
      title: "Tamper-Evident Audit",
      description:
        "Database triggers reject UPDATE/DELETE/TRUNCATE. Advisory locks serialize writes into an HMAC-SHA256 hash chain.",
      icon: History,
    },
  ];

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100">
      {/* Top Command Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060B18]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <BrandMark className="h-8 w-8" />
            <div className="leading-none">
              <span className="block text-sm font-bold tracking-wider text-white">TRUSTVAULT</span>
              <span className="block font-mono text-[10px] uppercase tracking-widest text-blue-400">
                Zero-Trust Document Control
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="text-slate-300 hover:bg-slate-900 hover:text-white"
            >
              <Link href="/login">Sign in</Link>
            </Button>
            <Button asChild variant="accent" size="sm">
              <Link href="/signup">
                Open Vault
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Split Editorial Hero */}
      <section className="bg-vault-grid border-b border-slate-800/80">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-24">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-md border border-blue-500/30 bg-blue-500/10 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-blue-300">
              <Terminal className="h-3.5 w-3.5" />
              Server-Side Authorization · RLS · HMAC Audit
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl lg:leading-[1.12]">
              Share confidential files without{" "}
              <span className="text-blue-400">surrendering control</span>.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              TrustVault evaluates every view and download against live database state, blocks
              uninvited access with zero enumeration leaks, revokes grants instantaneously, and
              proves log integrity cryptographically.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button asChild size="lg" variant="accent">
                <Link href="/signup">
                  Create Secure Account
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="border-slate-700 bg-slate-900/90 text-slate-100 hover:bg-slate-800 hover:text-white"
              >
                <Link href="/login">Sign in to Console</Link>
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-slate-800/80 pt-6 font-mono text-xs">
              <div>
                <p className="text-slate-400">STORAGE</p>
                <p className="mt-1 font-semibold text-white">Private UUID</p>
              </div>
              <div>
                <p className="text-slate-400">REVOCATION</p>
                <p className="mt-1 font-semibold text-white">Transactional</p>
              </div>
              <div>
                <p className="text-slate-400">AUDIT TRAIL</p>
                <p className="mt-1 font-semibold text-white">HMAC-SHA256</p>
              </div>
            </div>
          </div>

          {/* Right Live Request Gate Blueprint */}
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0A1124] shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/80 px-4 py-3">
                <div className="flex items-center gap-2 font-mono text-xs text-slate-300">
                  <Database className="h-3.5 w-3.5 text-blue-400" />
                  <span>REQUEST_AUTHORIZATION_PIPELINE.ts</span>
                </div>
                <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  DENY BY DEFAULT
                </span>
              </div>
              <div className="divide-y divide-slate-800/70 p-2">
                {pipelineStages.map((stage) => (
                  <div
                    key={stage.step}
                    className="flex items-center justify-between gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-slate-900/70"
                  >
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 font-mono text-xs font-bold text-blue-400">
                        {stage.step}
                      </span>
                      <div>
                        <p className="font-mono text-xs font-semibold text-white sm:text-sm">
                          {stage.label}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-400">{stage.detail}</p>
                      </div>
                    </div>
                    <span className="shrink-0 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                      {stage.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architectural White Section: G1-G5 Matrix */}
      <section className="bg-[#F8FAFC] py-20 text-slate-900">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-8 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-blue-700">
                Security Specification
              </p>
              <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                Five Verifiable Security Guarantees (G1–G5)
              </h2>
            </div>
            <p className="max-w-md text-sm text-slate-600">
              Verified by automated Vitest integration tests and multi-browser Playwright attack
              scenarios.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {guarantees.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.code}
                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-blue-300 hover:shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#060B18] text-blue-400">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="font-mono text-xs font-bold text-slate-400">
                        {item.num} / {item.code}
                      </span>
                    </div>
                    <h3 className="mt-5 text-base font-bold text-slate-950">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {item.description}
                    </p>
                  </div>
                  <div className="mt-5 flex items-center gap-1.5 border-t border-slate-100 pt-3 font-mono text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    ENFORCED SERVER-SIDE
                  </div>
                </div>
              );
            })}

            {/* 6th Architectural CTA Tile */}
            <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#060B18] p-6 text-white shadow-sm">
              <div>
                <p className="font-mono text-xs uppercase tracking-widest text-blue-400">
                  Ready to inspect
                </p>
                <h3 className="mt-3 text-xl font-bold leading-snug">
                  Launch your zero-trust workspace
                </h3>
                <p className="mt-2 text-sm text-slate-300">
                  Upload confidential PDFs, Office files, images, or text documents with full
                  audit chain verification.
                </p>
              </div>
              <Button asChild variant="accent" className="mt-6 w-full">
                <Link href="/signup">
                  Get Started Now
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-800 bg-[#060B18] py-8 text-center font-mono text-xs text-slate-400">
        TRUSTVAULT · ZERO-TRUST DOCUMENT SHARING &amp; TAMPER-EVIDENT AUDITING PLATFORM
      </footer>
    </div>
  );
}
