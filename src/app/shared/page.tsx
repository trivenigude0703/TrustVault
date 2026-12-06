import { AppShell } from "@/components/app-shell";
import { DocumentTable } from "@/components/document-table";
import { listDocumentsForUser } from "@/lib/security";
import { getServerPageUser } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function SharedWithMePage() {
  const user = await getServerPageUser();
  const { shared } = await listDocumentsForUser(user);

  return (
    <AppShell
      user={user}
      title="Shared With Me"
      description="Documents explicitly shared with your account. Download is restricted to DOWNLOAD grants."
    >
      <DocumentTable mode="shared" documents={shared} />
    </AppShell>
  );
}
