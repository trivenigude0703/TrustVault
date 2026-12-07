import { AppShell } from "@/components/app-shell";
import { UploadClient } from "@/components/upload-client";
import { getServerPageUser } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function UploadDocumentPage() {
  const user = await getServerPageUser();

  return (
    <AppShell
      user={user}
      title="Upload Document"
      description="Files are validated by content signature and stored in a private vault."
    >
      <UploadClient />
    </AppShell>
  );
}
