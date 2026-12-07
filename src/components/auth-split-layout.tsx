import React from "react";
import Link from "next/link";
import { CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";

interface AuthSplitLayoutProps {
  heading: string;
  subheading: string;
  children: React.ReactNode;
}

export function AuthSplitLayout({ heading, subheading, children }: AuthSplitLayoutProps) {
  return (
    <div className="grid min-h-screen lg:grid-cols-12">
      {/* Left Security Dossier Panel */}
      <div className="relative hidden flex-col justify-between bg-[#060B18] bg-vault-grid p-10 text-slate-100 lg:col-span-5 lg:flex">
        <div>
          <Link href="/" className="inline-flex items-center gap-3">
            <BrandMark className="h-9 w-9" />
            <div>
              <span className="block text-base font-bold tracking-tight text-white">
                TRUSTVAULT
              </span>
              <span className="block font-mono text-[10px] uppercase tracking-widest text-blue-400">
                Zero-Trust Document Control
              </span>
            </div>
          </Link>
        </div>

        <div className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-md border border-blue-500/30 bg-blue-500/10 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-blue-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            Server-Enforced Security Gates
          </div>

          <h2 className="text-3xl font-bold leading-tight tracking-tight text-white">
            Confidential sharing where every byte is verified before delivery.
          </h2>

          <div className="space-y-3 border-l-2 border-blue-600/60 pl-4 text-sm text-slate-300">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
              <span>Private vault storage with zero public links or client-side bypasses.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
              <span>Instant permission revocation evaluated live on every request.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
              <span>Append-only audit trail protected by HMAC-SHA256 hash chaining.</span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-800/80 pt-6 font-mono text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-blue-400" />
            SESSION-AUTHENTICATED
          </span>
          <span>G1 – G5 COMPLIANT</span>
        </div>
      </div>

      {/* Right Form Canvas */}
      <div className="flex flex-col justify-center bg-slate-50 px-4 py-12 sm:px-8 lg:col-span-7">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center gap-2.5 lg:hidden">
            <BrandMark className="h-8 w-8" />
            <span className="text-lg font-bold tracking-tight text-slate-950">TrustVault</span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">{heading}</h1>
            <p className="text-sm text-slate-500">{subheading}</p>
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}
