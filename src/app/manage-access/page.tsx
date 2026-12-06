import { AppShell } from "@/components/app-shell";
import { SharePanel } from "@/components/share-panel";
import { listDocumentsForUser } from "@/lib/security";
import { getServerPageUser } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function ManageAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ documentId?: string }>;
}) {
  const user = await getServerPageUser();
  const { owned } = await listDocumentsForUser(user);
  const { documentId } = await searchParams;

  return (
    <AppShell
      user={user}
      title="Manage Access"
      description="Inspect active shares and revoke permissions immediately."
    >
      <SharePanel ownedDocuments={owned} initialDocumentId={documentId} mode="manage" />
    </AppShell>
  );
}
