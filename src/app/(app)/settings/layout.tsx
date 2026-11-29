import { requireOrg } from "@/lib/tenant";
import { getT } from "@/i18n/server";
import { settingsLinks } from "@/lib/settings-nav";
import { SettingsTabs } from "@/components/app-nav";

/** Every settings page shares the tabs between them. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireOrg();
  const t = await getT();
  return (
    <div className="space-y-6">
      <SettingsTabs items={settingsLinks(ctx, t)} />
      {children}
    </div>
  );
}
