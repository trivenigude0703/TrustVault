import Link from "next/link";
import { Files, FolderUp, History, Share2, Users } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listAuditLogsForUser, listDocumentsForUser } from "@/lib/security";
import { getServerPageUser } from "@/lib/server-page-auth";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getServerPageUser();
  const [{ owned, shared }, auditResult] = await Promise.all([
    listDocumentsForUser(user),
    listAuditLogsForUser({ actor: user, scope: "owner", page: 1, pageSize: 100 }),
  ]);

  const sharedOutCount = owned.filter((d) => (d.activeShareCount ?? 0) > 0).length;
  const recentLogs = [...auditResult.entries].reverse().slice(0, 8);

  return (
    <AppShell
      user={user}
      title="Security Dashboard"
      description={`Signed in as ${user.fullName} (${user.role})`}
      actions={
        <Button asChild variant="accent">
          <Link href="/upload">
            <FolderUp className="h-4 w-4" />
            Upload Document
          </Link>
        </Button>
      }
    >
      <div className="space-y-8">
        {/* Overview Cards */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-500">Total Documents</CardTitle>
              <Files className="h-4 w-4 text-blue-600" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{owned.length + shared.length}</p>
              <p className="mt-1 text-xs text-slate-500">{owned.length} owned · {shared.length} shared with you</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-500">Documents Shared</CardTitle>
              <Share2 className="h-4 w-4 text-blue-600" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{sharedOutCount}</p>
              <p className="mt-1 text-xs text-slate-500">Owned documents with active recipients</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-500">Shared With Me</CardTitle>
              <Users className="h-4 w-4 text-blue-600" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{shared.length}</p>
              <p className="mt-1 text-xs text-slate-500">Active incoming document permissions</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-slate-500">Recent Activity</CardTitle>
              <History className="h-4 w-4 text-blue-600" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-slate-900">{auditResult.total}</p>
              <p className="mt-1 text-xs text-slate-500">Tamper-evident events recorded</p>
            </CardContent>
          </Card>
        </div>

        {/* Quick Links to My Uploads & Shared With Me */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>My Uploads</CardTitle>
                <CardDescription>Private documents you own and manage</CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/uploads">View All</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {owned.length === 0 ? (
                <p className="text-sm text-slate-500">No uploads yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {owned.slice(0, 5).map((doc) => (
                    <li key={doc.id} className="flex items-center justify-between py-2.5 text-sm">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="truncate font-medium text-slate-900 hover:text-blue-600"
                      >
                        {doc.originalFilename}
                      </Link>
                      <Badge variant={doc.activeShareCount ? "blue" : "slate"}>
                        {doc.activeShareCount ? `Shared (${doc.activeShareCount})` : "Private"}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Shared With Me</CardTitle>
                <CardDescription>Documents shared with your account</CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/shared">View All</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {shared.length === 0 ? (
                <p className="text-sm text-slate-500">No documents shared with you yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {shared.slice(0, 5).map((doc) => (
                    <li key={doc.id} className="flex items-center justify-between py-2.5 text-sm">
                      <Link
                        href={`/documents/${doc.id}`}
                        className="truncate font-medium text-slate-900 hover:text-blue-600"
                      >
                        {doc.originalFilename}
                      </Link>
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

        {/* Recent Audit Activity */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Audit Activity</CardTitle>
              <CardDescription>Latest security events on your account and documents</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/audit">Full Audit Trail</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recentLogs.length === 0 ? (
              <p className="text-sm text-slate-500">No audit activity yet.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Actor</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Document</TableHead>
                    <TableHead>Timestamp</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentLogs.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>{entry.actorEmail || entry.actorName || "System"}</TableCell>
                      <TableCell>
                        <Badge variant="slate">{entry.action}</Badge>
                      </TableCell>
                      <TableCell>{entry.documentName || "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {formatDateTime(entry.timestamp)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
