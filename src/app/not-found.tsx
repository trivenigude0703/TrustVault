import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 text-center text-slate-100">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-400">
        <FileQuestion className="h-8 w-8" />
      </div>
      <p className="mt-4 font-mono text-sm font-semibold text-blue-400">HTTP 404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">Resource Not Found</h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        The requested page or document does not exist or is not accessible to your account.
      </p>
      <div className="mt-6 flex gap-3">
        <Button asChild variant="accent">
          <Link href="/dashboard">Go to Dashboard</Link>
        </Button>
        <Button asChild variant="outline" className="border-slate-700 bg-slate-900 text-white hover:bg-slate-800">
          <Link href="/">Home</Link>
        </Button>
      </div>
    </div>
  );
}
