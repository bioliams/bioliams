import Link from "next/link";
import { requireOrg } from "@/lib/tenant";
import { getTypeCounts } from "@/lib/services/entity-types";
import { listAudit } from "@/lib/services/audit";
import {
  registrationsByWeek,
  stockFlowByWeek,
  mostUsedItems,
  activityByMember,
  summaryNumbers,
} from "@/lib/services/analytics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { actionLabel } from "@/lib/audit-summary";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { labOverview } from "@/lib/services/overview";
import { can } from "@/lib/permissions";
import { Count, Freezers, SetupChecklist, StockHealth, WaitingOnYou, Welcome } from "./dashboard-parts";
import { cookies } from "next/headers";
import { SETUP_HIDDEN_COOKIE, setupProgress } from "@/lib/services/setup";
import { ActorChip } from "@/components/actor-chip";
import { BarChart, DualBarChart, HBarList } from "@/components/charts";
import { fillWeeks } from "@/lib/weeks";
import { getT } from "@/i18n/server";
import { formatDate } from "@/i18n/format";
import { intlTag, type Locale } from "@/i18n/config";

function weekLabel(iso: string, locale: Locale) {
  return new Intl.DateTimeFormat(intlTag(locale), { month: "short", day: "numeric" }).format(
    new Date(iso)
  );
}

export default async function DashboardPage() {
  const ctx = await requireOrg();
  const t = await getT();

  // The checklist is for whoever sets the lab up; it goes once it's done or hidden.
  const showSetup =
    can(ctx, "members:manage") && (await cookies()).get(SETUP_HIDDEN_COOKIE)?.value !== "1";

  const [counts, recent, overview, setup] = await Promise.all([
    getTypeCounts(ctx.orgId),
    listAudit(ctx.orgId, { limit: 10 }),
    labOverview(ctx.orgId, ctx.userId, {
      approve: can(ctx, "biobank:approve"),
      prepare: can(ctx, "biobank:manage"),
    }),
    showSetup ? setupProgress(ctx.orgId) : null,
  ]);

  const [regs, flow, topItems, byMember, totals] = await Promise.all([
    registrationsByWeek(ctx.orgId),
    stockFlowByWeek(ctx.orgId),
    mostUsedItems(ctx.orgId),
    activityByMember(ctx.orgId),
    summaryNumbers(ctx.orgId),
  ]);
  // Twelve weeks on the axis, quiet weeks included, so one busy week reads as
  // one bar among twelve rather than a block across the chart.
  const regWeeks = regs.length ? fillWeeks(regs, 12, (week) => ({ week, count: 0 })) : [];
  const flowWeeks = flow.length ? fillWeeks(flow, 12, (week) => ({ week, consumed: 0, received: 0 })) : [];

  const stats = [
    { label: t("dashboard.stats.records"), value: totals.records, href: "/search" },
    { label: t("dashboard.stats.lowStock"), value: totals.lowStock, href: "/inventory" },
    { label: t("dashboard.stats.openOrders"), value: totals.openOrders, href: "/purchasing" },
    { label: t("dashboard.stats.checkedOut"), value: totals.checkedOut, href: null },
  ];

  return (
    <div className="space-y-6">
      <Welcome name={ctx.userName} />

      {setup && setup.some((s) => !s.done) && <SetupChecklist steps={setup} />}

      <WaitingOnYou waiting={overview.waiting} />

      <div className="grid gap-4 lg:grid-cols-5">
        <StockHealth
          health={overview.health}
          attention={overview.attention}
          stockTypes={counts.filter((c) => c.isInventory).map(({ name, slug }) => ({ name, slug }))}
          canWrite={can(ctx, "records:write")}
          className="lg:col-span-3"
        />
        <Freezers freezers={overview.freezers} className="lg:col-span-2" />
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">{t("dashboard.records")}</h2>
        {counts.length === 0 ? (
          <Card>
            <CardContent className="p-0">
              <EmptyState art="flask" title={t("dashboard.noTypes")} />
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {counts.map((c) => (
              <Link key={c.typeId} href={`/t/${c.slug}`} className="lift group relative overflow-hidden rounded-xl border bg-card p-4">
                <span
                  className="absolute inset-y-0 start-0 w-1"
                  style={{ backgroundColor: c.color ?? "#64748b" }}
                  aria-hidden
                />
                <p className="text-sm text-muted-foreground">{c.name}</p>
                <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums"><Count n={c.total} /></p>
                <span
                  className="pointer-events-none absolute -bottom-6 -end-6 size-20 rounded-full opacity-10 transition-opacity group-hover:opacity-20"
                  style={{ backgroundColor: c.color ?? "#64748b" }}
                  aria-hidden
                />
              </Link>
            ))}
          </div>
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("dashboard.recent")}</CardTitle>
        </CardHeader>
        <CardContent>
          {recent.length === 0 ? (
            <EmptyState compact art="clipboard" title={t("dashboard.nothingYet")} />
          ) : (
            <ol className="relative space-y-3 border-s ps-5 text-sm max-sm:[&>li:nth-child(n+6)]:hidden">
              {recent.map(({ entry, actorName, actorImage }) => (
                <li key={entry.id} className="relative">
                  <span className="absolute -start-[1.6rem] top-1.5 size-2.5 rounded-full border-2 border-card bg-primary" aria-hidden />
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0">
                      <span className="font-medium">{actionLabel(entry.action, t)}</span>
                      <span className="text-muted-foreground"> — {entry.targetLabel ?? entry.targetId}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      <ActorChip name={actorName} image={actorImage} /> · {formatDate(entry.createdAt, t.locale)}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
       <div className="space-y-4">
      <PageHeader
        title={t("dashboard.analytics")}
        description={t("dashboard.analyticsDesc")}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => {
          const body = (
            <Card
              key={stat.label}
              className={stat.href ? "transition-colors hover:border-primary/40" : ""}
            >
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {stat.label}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-semibold tabular-nums">{typeof stat.value === "number" ? <Count n={stat.value} /> : stat.value}</p>
              </CardContent>
            </Card>
          );
          return stat.href ? (
            <Link key={stat.label} href={stat.href}>
              {body}
            </Link>
          ) : (
            body
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("dashboard.registered")}</CardTitle>
          </CardHeader>
          <CardContent>
            <BarChart
              data={regWeeks.map((r) => ({ label: weekLabel(r.week, t.locale), value: r.count }))}
              emptyText={t("dashboard.noData")}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("dashboard.flow")}</CardTitle>
          </CardHeader>
          <CardContent>
            <DualBarChart
              data={flowWeeks.map((f) => ({
                label: weekLabel(f.week, t.locale),
                a: f.consumed,
                b: f.received,
              }))}
              seriesLabels={[t("dashboard.used"), t("dashboard.received")]}
              emptyText={t("dashboard.noData")}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("dashboard.mostUsed")}</CardTitle>
          </CardHeader>
          <CardContent>
            <HBarList
              data={topItems.map((item) => ({
                label: item.name,
                value: item.uses,
                hint: `${item.total} ${item.unit}`,
              }))}
              formatValue={(v) => t("dashboard.uses", { count: v })}
              emptyText={t("dashboard.noData")}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("dashboard.byMember")}</CardTitle>
          </CardHeader>
          <CardContent>
            <HBarList
              data={byMember.map((m) => ({ label: m.name, value: m.events }))}
              formatValue={(v) => t("dashboard.events", { count: v })}
              emptyText={t("dashboard.noData")}
            />
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        {t("dashboard.footnote")}
      </p>
    </div>
    </div>
  );
}
