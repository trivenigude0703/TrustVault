import { AppShell } from "@/components/app-shell";
import { SharePanel } from "@/components/share-panel";
import { listDocumentsForUser } from "@/lib/security";
import { getServerPageUser } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function ShareDocumentPage({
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
      title="Share Document"
      description="Grant VIEW or DOWNLOAD permissions to specific registered users."
    >
      <SharePanel ownedDocuments={owned} initialDocumentId={documentId} mode="share" />
    </AppShell>
  );
}
