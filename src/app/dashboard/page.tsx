import Link from "next/link";
import { ArrowUpRight, Files, FolderUp, History, Lock, Share2, Users } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listAuditLogsForUser, listDocumentsForUser } from "@/lib/security";
import { getServerPageUser } from "@/lib/server-page-auth";
import { formatBytes, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getServerPageUser();
  const [{ owned, shared }, auditResult] = await Promise.all([
    listDocumentsForUser(user),
    listAuditLogsForUser({ actor: user, scope: "owner", page: 1, pageSize: 100 }),
  ]);

  const sharedOutCount = owned.filter((d) => (d.activeShareCount ?? 0) > 0).length;
  const recentLogs = [...auditResult.entries].reverse().slice(0, 7);

  const metrics = [
    {
      label: "TOTAL DOCUMENTS",
      value: owned.length + shared.length,
      sub: `${owned.length} owned · ${shared.length} shared`,
      icon: Files,
      stripe: "border-l-blue-600",
    },
    {
      label: "DOCUMENTS SHARED",
      value: sharedOutCount,
      sub: "Active outbound grants",
      icon: Share2,
      stripe: "border-l-indigo-600",
    },
    {
      label: "SHARED WITH ME",
      value: shared.length,
      sub: "Incoming active permissions",
      icon: Users,
      stripe: "border-l-sky-600",
    },
    {
      label: "RECENT ACTIVITY",
      value: auditResult.total,
      sub: "HMAC-chained audit events",
      icon: History,
      stripe: "border-l-emerald-600",
    },
  ];

  return (
    <AppShell
      user={user}
      title="Security Dashboard"
      description={`Zero-trust workspace for ${user.fullName}`}
      actions={
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/audit">
              <History className="h-3.5 w-3.5" />
              Verify Audit
            </Link>
          </Button>
          <Button asChild variant="accent" size="sm">
            <Link href="/upload">
              <FolderUp className="h-3.5 w-3.5" />
              Upload Document
            </Link>
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Telemetry KPI Strip */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((m) => {
            const Icon = m.icon;
            return (
              <Card key={m.label} className={`border-l-4 ${m.stripe}`}>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-500">
                      {m.label}
                    </span>
                    <Icon className="h-4 w-4 text-slate-400" />
                  </div>
                  <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
                    {m.value}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{m.sub}</p>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Split Asymmetric Command Workspace */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left 7 Columns: Document Vaults */}
          <div className="space-y-6 lg:col-span-7">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <CardTitle className="text-base">My Uploads</CardTitle>
                  <CardDescription>Private documents you own and control</CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/uploads">
                    Manage All
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="pt-4">
                {owned.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                    No uploads yet. Upload a confidential document to get started.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {owned.slice(0, 5).map((doc) => (
                      <li
                        key={doc.id}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/documents/${doc.id}`}
                            className="block truncate font-semibold text-slate-900 hover:text-blue-700"
                          >
                            {doc.originalFilename}
                          </Link>
                          <p className="font-mono text-[11px] text-slate-400">
                            {formatBytes(doc.fileSize)} · {formatDateTime(doc.createdAt)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant={doc.activeShareCount ? "blue" : "slate"}>
                            {doc.activeShareCount ? `Shared (${doc.activeShareCount})` : "Private"}
                          </Badge>
                          <Button asChild variant="ghost" size="sm">
                            <Link href={`/share?documentId=${doc.id}`}>Share</Link>
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <CardTitle className="text-base">Shared With Me</CardTitle>
                  <CardDescription>Active incoming grants from other owners</CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/shared">
                    Open Inbox
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="pt-4">
                {shared.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                    No documents currently shared with your account.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {shared.slice(0, 5).map((doc) => (
                      <li
                        key={doc.id}
                        className="flex items-center justify-between gap-3 py-3 text-sm"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/documents/${doc.id}`}
                            className="block truncate font-semibold text-slate-900 hover:text-blue-700"
                          >
                            {doc.originalFilename}
                          </Link>
                          <p className="text-xs text-slate-500">
                            From {doc.ownerName || doc.ownerEmail || "Owner"}
                          </p>
                        </div>
                        <Badge variant={doc.accessLevel === "DOWNLOAD" ? "green" : "amber"}>
                          {doc.accessLevel}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right 5 Columns: Chronological Security Timeline */}
          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Lock className="h-4 w-4 text-blue-600" />
                  Recent Audit Activity
                </CardTitle>
                <CardDescription>Live tamper-evident event stream</CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/audit">Full Log</Link>
              </Button>
            </CardHeader>
            <CardContent className="pt-5">
              {recentLogs.length === 0 ? (
                <p className="text-sm text-slate-500">No audit activity yet.</p>
              ) : (
                <div className="relative space-y-5 pl-5 before:absolute before:bottom-2 before:left-1.5 before:top-2 before:w-px before:bg-slate-200">
                  {recentLogs.map((entry) => {
                    const dotColor =
                      entry.action === "REVOKE" || entry.action === "DELETE"
                        ? "bg-amber-500"
                        : entry.action === "ACCESS_DENIED"
                          ? "bg-red-600"
                          : "bg-blue-600";
                    return (
                      <div key={entry.id} className="relative">
                        <span
                          className={`absolute -left-[18px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${dotColor}`}
                        />
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge variant="slate" className="font-mono text-[10px]">
                              {entry.action}
                            </Badge>
                            <span className="font-mono text-[11px] text-slate-400">
                              #{entry.seq}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400">
                            {formatDateTime(entry.timestamp)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-xs font-medium text-slate-800">
                          {entry.documentName ? entry.documentName : "Account Session"} ·{" "}
                          <span className="text-slate-500">
                            {entry.actorEmail || entry.actorName || "System"}
                          </span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
