import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 text-center text-slate-100">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
        <ShieldAlert className="h-8 w-8" />
      </div>
      <p className="mt-4 font-mono text-sm font-semibold text-red-400">HTTP 403</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">Access Denied</h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        You do not have permission to access this resource. Authorization is enforced server-side
        and all unauthorized attempts are audited.
      </p>
      <div className="mt-6 flex gap-3">
        <Button asChild variant="accent">
          <Link href="/dashboard">Return to Dashboard</Link>
        </Button>
        <Button asChild variant="outline" className="border-slate-700 bg-slate-900 text-white hover:bg-slate-800">
          <Link href="/">Home</Link>
        </Button>
      </div>
    </div>
  );
}
