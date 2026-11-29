import Link from "next/link";
import { Suspense } from "react";
import { NavProgress } from "@/components/nav-progress";
import { requireOrg } from "@/lib/tenant";
import { listEntityTypes } from "@/lib/services/entities";
import { db } from "@/db";
import { organization } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ScanLine } from "lucide-react";
import { UserMenu } from "@/components/user-menu";
import { MobileNav } from "@/components/mobile-nav";
import { AppNav, type NavSection } from "@/components/app-nav";
import { settingsLinks } from "@/lib/settings-nav";
import { initials } from "@/lib/initials";
import { GlobalSearch } from "@/components/global-search";
import { ThemeToggle } from "@/components/theme-toggle";
import { CommandPalette } from "@/components/command-palette";
import { Button } from "@/components/ui/button";
import { getT } from "@/i18n/server";
import { after } from "next/server";
import { NotificationBell } from "@/components/notification-bell";
import { InstallAppButton } from "@/components/pwa";
import { OfflineStatus } from "@/components/offline-status";
import { OfflineProvider } from "@/lib/offline-actions";
import { deploymentFor } from "@/lib/deployment";
import { roleLabel, roleOptions } from "@/lib/services/roles";
import {
  countUnread,
  describeNotification,
  emailAlarms,
  listNotifications,
  notificationHref,
  syncStockAlerts,
} from "@/lib/services/notifications";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireOrg();
  const t = await getT();
  // Both only need the org id — issue them together rather than round-tripping twice.
  const [[org], types] = await Promise.all([
    db.select().from(organization).where(eq(organization.id, ctx.orgId)),
    listEntityTypes(ctx.orgId),
  ]);

  // Re-evaluate alarms on every load: stock changes through many paths, and
  // expiry changes with nothing but the date. Email goes out after the
  // response so nobody waits on the mail server.
  const raised = await syncStockAlerts(ctx.orgId);
  if (raised.length > 0) after(() => emailAlarms(ctx.orgId, raised));
  const [unread, recentAlarms] = await Promise.all([
    countUnread(ctx.orgId, ctx.userId, ctx.projectIds),
    listNotifications(ctx.orgId, ctx.userId, ctx.projectIds, { open: true, limit: 8 }),
  ]);

  const deployment = deploymentFor(t.locale);
  const myRole = roleLabel(await roleOptions(ctx.orgId, t as never), ctx.role);

  // Grouped by what people come to do: the day's work first, the lab's
  // structure next, then records, then settings.
  const sections: NavSection[] = [
    {
      links: [
        { href: "/", label: t("nav.dashboard"), icon: "dashboard" },
        { href: "/notifications", label: t("nav.notifications"), icon: "notifications", badge: unread },
        { href: "/scan", label: t("nav.scan"), icon: "scan" },
      ],
    },
    {
      label: t("nav.dailyWork"),
      links: [
        { href: "/inventory/use", label: t("nav.useStock"), icon: "useStock" },
        { href: "/biobank", label: t("nav.biobank"), icon: "biobank" },
        { href: "/results", label: t("nav.results"), icon: "results" },
        { href: "/purchasing", label: t("nav.purchasing"), icon: "purchasing" },
      ],
    },
    {
      label: t("nav.labSection"),
      links: [
        { href: "/locations", label: t("nav.storage"), icon: "storage" },
        { href: "/inventory", label: t("nav.inventory"), icon: "inventory", exact: true },
        { href: "/assistant", label: t("nav.assistant"), icon: "assistant" },
      ],
    },
    {
      label: t("nav.registries"),
      links: types.map((ty) => ({ href: `/t/${ty.slug}`, label: ty.name, color: ty.color })),
    },
    // One way in to settings; the pages themselves carry tabs between them.
    {
      links: [
        {
          href: settingsLinks(ctx, t)[0].href,
          match: "/settings",
          label: t("nav.settings"),
          icon: "settings",
        },
      ],
    },
  ];
  // Sidebar pages are fetched ahead of time so a click draws them at once
  // (and kept a minute; any save clears them). Stock levels are the exception:
  // those should be current to the second, so they load when clicked.
  const LIVE = new Set(["/inventory", "/inventory/use"]);
  const navSections = sections.map((section) => ({
    ...section,
    links: section.links.map((link) => ({ ...link, prefetch: !LIVE.has(link.href) })),
  }));

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-e border-sidebar-border bg-sidebar text-sidebar-foreground md:flex print:hidden">
        {/* Brand lockup: the mark in a tile, the name, and whose lab this is.
            An install run for someone wears their mark and name here, so the
            app reads as theirs rather than as BioLIMS with a logo at the foot. */}
        <div className="px-4 pb-3 pt-5">
          <Link href="/" className="group flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-card shadow-[var(--shadow-soft)] ring-1 ring-border/70 transition-transform group-hover:-rotate-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={deployment?.icon ?? "/brand-mark.png"} alt="" className="size-6 object-contain" />
            </span>
            <span className="min-w-0 leading-tight">
              <span dir="auto" className="block truncate text-[15px] font-semibold tracking-tight text-foreground">
                {deployment?.name ?? "BioLIMS"}
              </span>
              <span dir="auto" className="block truncate text-xs text-muted-foreground">
                {deployment && (!org?.name || org.name === deployment.name)
                  ? t("nav.labManagement")
                  : (org?.name ?? t("nav.lab"))}
              </span>
            </span>
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <AppNav sections={navSections} />
          {types.length === 0 && <p className="px-3 pt-2 text-xs text-muted-foreground">{t("nav.noTypes")}</p>}
        </div>
        <div className="border-t border-sidebar-border p-3">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary to-[var(--brand-2)] text-xs font-semibold text-white">
              {ctx.userImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={ctx.userImage} alt="" className="size-full object-cover" />
              ) : (
                initials(ctx.userName)
              )}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-medium text-foreground">{ctx.userName}</span>
              <span className="block truncate text-xs text-muted-foreground">{myRole}</span>
            </span>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Frosted, and stays put: the page scrolls beneath it. */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-border/60 bg-background/70 px-4 backdrop-blur-xl backdrop-saturate-150 md:px-8 print:hidden">
          <div className="flex min-w-0 items-center gap-1">
            <MobileNav sections={navSections} />
            {/* Phones have no sidebar: the mark and the lab's name stand in for it. */}
            <Link href="/" className="flex min-w-0 items-center gap-2 md:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={deployment?.icon ?? "/brand-mark.png"} alt="" className="size-6 shrink-0 rounded object-contain" />
              <span dir="auto" className="truncate text-sm font-semibold">{org?.name ?? t("nav.lab")}</span>
            </Link>
          </div>
          <div className="flex items-center gap-1">
            <GlobalSearch />
            <NotificationBell
              unread={unread}
              items={recentAlarms.map((n) => ({
                id: n.id,
                kind: n.kind,
                message: describeNotification(n, t),
                href: notificationHref(n),
                read: n.read,
              }))}
            />
            <InstallAppButton />
            <ThemeToggle />
            <Button variant="ghost" size="icon" asChild aria-label={t("nav.scan")}>
              <Link href="/scan">
                <ScanLine className="size-5" />
              </Link>
            </Button>
            <UserMenu name={ctx.userName} role={myRole} image={ctx.userImage} />
          </div>
        </header>
        <Suspense>
          <NavProgress />
        </Suspense>
        <OfflineStatus userId={ctx.userId} />
        <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
          <OfflineProvider userId={ctx.userId}>
            <div className="page-enter mx-auto w-full max-w-[1400px] space-y-0">{children}</div>
          </OfflineProvider>
        </main>
        <CommandPalette />
      </div>
    </div>
  );
}
