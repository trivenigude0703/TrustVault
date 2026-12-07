import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#060B18] bg-vault-grid px-4 text-center text-slate-100">
      <BrandMark className="mb-6 h-10 w-10" />
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#0A1124] p-8 shadow-2xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 text-red-400">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <p className="mt-4 font-mono text-xs font-semibold uppercase tracking-widest text-red-400">
          HTTP 403 · FORBIDDEN
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">Access Denied</h1>
        <p className="mt-2 text-sm text-slate-400">
          You do not have permission to access this resource. Authorization is enforced server-side
          and unauthorized attempts are audited.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button asChild variant="accent">
            <Link href="/dashboard">Return to Dashboard</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="border-slate-700 bg-slate-900 text-white hover:bg-slate-800"
          >
            <Link href="/">Home</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
