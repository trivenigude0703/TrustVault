import { AppShell } from "@/components/app-shell";
import { AuditTable } from "@/components/audit-table";
import { getServerPageUser } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function AuditHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ documentId?: string }>;
}) {
  const user = await getServerPageUser();
  const { documentId } = await searchParams;

  return (
    <AppShell
      user={user}
      title="Audit History"
      description="Tamper-evident chronological activity log for documents you own."
    >
      <AuditTable scope="owner" initialDocumentId={documentId || ""} />
    </AppShell>
  );
}
