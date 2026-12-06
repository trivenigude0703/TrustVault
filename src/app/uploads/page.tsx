import Link from "next/link";
import { FolderUp } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { UploadsClient } from "@/components/uploads-client";
import { listDocumentsForUser } from "@/lib/security";
import { getServerPageUser } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function MyUploadsPage() {
  const user = await getServerPageUser();
  const { owned } = await listDocumentsForUser(user);

  return (
    <AppShell
      user={user}
      title="My Uploads"
      description="Documents you own. Private by default until explicitly shared."
      actions={
        <Button asChild variant="accent">
          <Link href="/upload">
            <FolderUp className="h-4 w-4" />
            Upload Document
          </Link>
        </Button>
      }
    >
      <UploadsClient initialDocuments={owned} />
    </AppShell>
  );
}
