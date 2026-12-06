import { AppShell } from "@/components/app-shell";
import { SettingsClient } from "@/components/settings-client";
import { getServerPageUser } from "@/lib/server-page-auth";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getServerPageUser();

  return (
    <AppShell
      user={user}
      title="Profile & Settings"
      description="Manage your personal display name and authentication credentials."
    >
      <SettingsClient initialUser={user} />
    </AppShell>
  );
}
