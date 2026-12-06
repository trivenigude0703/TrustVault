import { AppShell } from "@/components/app-shell";
import { AuditTable } from "@/components/audit-table";
import { getServerPageAdmin } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage() {
  const admin = await getServerPageAdmin();

  return (
    <AppShell
      user={admin}
      title="Platform Audit Dashboard"
      description="Complete tamper-evident security audit history across all users and documents."
    >
      <AuditTable scope="admin" />
    </AppShell>
  );
}
