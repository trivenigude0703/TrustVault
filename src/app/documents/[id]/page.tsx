import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { DocumentViewerClient } from "@/components/document-viewer-client";
import { getDocumentForUser } from "@/lib/security";
import { getServerPageUser } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function DocumentViewerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await getServerPageUser();
  const { id } = await params;

  let docData: Awaited<ReturnType<typeof getDocumentForUser>>;
  try {
    docData = await getDocumentForUser(user, id);
  } catch {
    notFound();
  }

  return (
    <AppShell
      user={user}
      title="Document Viewer"
      description="Live database authorization verified before streaming private document bytes."
    >
      <DocumentViewerClient
        doc={{
          id: docData.document.id,
          originalFilename: docData.document.originalFilename,
          mimeType: docData.document.mimeType,
          fileSize: docData.document.fileSize,
          sha256Checksum: docData.document.sha256Checksum,
          createdAt: docData.document.createdAt,
          accessLevel: docData.accessLevel,
        }}
      />
    </AppShell>
  );
}
