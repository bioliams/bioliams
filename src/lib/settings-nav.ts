import { can, type Grantee } from "@/lib/permissions";
import type { T } from "@/i18n/translate";
import type { NavItem } from "@/components/app-nav";

/**
 * The settings pages this person may open, in one place: the sidebar links
 * to the first of them, and the settings tabs list them all.
 */
export function settingsLinks(ctx: Grantee, t: T): NavItem[] {
  return [
    ...(can(ctx, "schema:write") ? [{ href: "/settings/types", label: t("nav.recordTypes"), icon: "types" as const }] : []),
    { href: "/settings/members", label: t("nav.members"), icon: "members" as const },
    ...(can(ctx, "members:manage") ? [{ href: "/settings/roles", label: t("nav.roles"), icon: "roles" as const }] : []),
    { href: "/settings/projects", label: t("nav.projects"), icon: "projects" as const },
    ...(can(ctx, "keys:manage") ? [{ href: "/settings/api-keys", label: t("nav.apiKeys"), icon: "apiKeys" as const }] : []),
    ...(can(ctx, "schema:write") ? [{ href: "/settings/ai", label: t("nav.aiAssistant"), icon: "ai" as const }] : []),
    { href: "/settings/audit", label: t("nav.auditLog"), icon: "audit" as const },
  ];
}
