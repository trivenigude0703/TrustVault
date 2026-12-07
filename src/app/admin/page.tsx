import Link from "next/link";
import { Files, History, Share2, ShieldCheck, Users } from "lucide-react";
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
import { getAdminPlatformOverview } from "@/lib/auth-service";
import { getServerPageAdmin } from "@/lib/server-page-auth";
import { formatBytes, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const admin = await getServerPageAdmin();
  const overview = await getAdminPlatformOverview();

  return (
    <AppShell
      user={admin}
      title="Admin Console"
      description="Platform-wide oversight of registered accounts, document metadata, and active shares."
      actions={
        <Button asChild variant="accent">
          <Link href="/admin/audit">
            <ShieldCheck className="h-4 w-4" />
            Platform Audit Logs
          </Link>
        </Button>
      }
    >
      <div className="space-y-8">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="border-l-4 border-l-blue-500">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                Registered Users
              </CardTitle>
              <Users className="h-4 w-4 text-blue-400" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-foreground">{overview.stats.totalUsers}</p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-indigo-500">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                Active Documents
              </CardTitle>
              <Files className="h-4 w-4 text-blue-400" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-foreground">{overview.stats.totalDocuments}</p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-sky-500">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                Active Shares
              </CardTitle>
              <Share2 className="h-4 w-4 text-blue-400" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-foreground">{overview.stats.activeShares}</p>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-emerald-500">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                Audit Events
              </CardTitle>
              <History className="h-4 w-4 text-blue-400" />
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold text-foreground">{overview.stats.totalAuditEvents}</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Users Directory</CardTitle>
            <CardDescription>All registered platform accounts and server-enforced roles.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Joined</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overview.users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium text-foreground">{u.fullName}</TableCell>
                    <TableCell>{u.email}</TableCell>
                    <TableCell>
                      <Badge variant={u.role === "ADMIN" ? "blue" : "slate"}>{u.role}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {formatDateTime(u.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Platform Document Metadata</CardTitle>
            <CardDescription>
              Metadata view for administrative oversight. File contents remain restricted by least privilege.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Document</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Uploaded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {overview.documents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                      No active documents on the platform.
                    </TableCell>
                  </TableRow>
                ) : (
                  overview.documents.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell className="font-medium text-foreground">
                        {doc.originalFilename}
                      </TableCell>
                      <TableCell>{doc.ownerEmail || doc.ownerName}</TableCell>
                      <TableCell>{doc.mimeType}</TableCell>
                      <TableCell className="font-mono text-xs">{formatBytes(doc.fileSize)}</TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                        {formatDateTime(doc.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
