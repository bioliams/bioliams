import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCheck,
  FlaskConical,
  HandHelping,
  PackageCheck,
  PackageX,
  ScanLine,
  Snowflake,
  Stamp,
  TimerOff,
} from "lucide-react";
import { getT } from "@/i18n/server";
import { intlTag } from "@/i18n/config";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { InventoryEmpty, type StockType } from "@/components/inventory-empty";
import { Amount } from "@/components/amount";
import { cn } from "@/lib/utils";
import type { FreezerSummary } from "@/lib/services/overview";
import type { SetupStep } from "@/lib/services/setup";
import { SetupHideButton } from "./setup-hide-button";

/** The band at the top: who you are, what day it is, and the three things people come to do. */
export async function Welcome({ name }: { name: string }) {
  const t = await getT();
  const dayFormat = new Intl.DateTimeFormat(intlTag(t.locale), {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: t.locale === "fa" ? "Asia/Tehran" : undefined,
  });
  // ICU's long Persian pattern comes out as "۱۴۰۵ آذر ۸, یکشنبه"; put the
  // parts in the order people write them: "یکشنبه، ۸ آذر ۱۴۰۵".
  const today =
    t.locale === "fa"
      ? (() => {
          const p = Object.fromEntries(dayFormat.formatToParts(new Date()).map((x) => [x.type, x.value]));
          return `${p.weekday}، ${p.day} ${p.month} ${p.year}`;
        })()
      : dayFormat.format(new Date());
  const first = name.trim().split(/\s+/)[0] ?? name;
  const actions = [
    { href: "/inventory/use", label: t("nav.useStock"), Icon: FlaskConical },
    { href: "/scan", label: t("nav.scan"), Icon: ScanLine },
    { href: "/biobank", label: t("dashboard.askBiobank"), Icon: HandHelping },
  ];
  return (
    <section className="relative overflow-hidden rounded-2xl border bg-card px-6 py-7 shadow-sm">
      {/* Soft washes of the two brand colours, and a few drifting "cells". */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_80%_at_0%_0%,color-mix(in_oklab,var(--primary)_14%,transparent),transparent_70%),radial-gradient(ellipse_45%_70%_at_100%_100%,color-mix(in_oklab,var(--brand-2)_14%,transparent),transparent_70%)] rtl:scale-x-[-1]"
      />
      <svg aria-hidden className="pointer-events-none absolute -end-6 -top-6 h-44 w-44 opacity-[0.16] max-sm:hidden" viewBox="0 0 100 100">
        <circle cx="62" cy="38" r="22" fill="none" stroke="var(--primary)" strokeWidth="1.5" />
        <circle cx="62" cy="38" r="8" fill="var(--primary)" />
        <circle cx="28" cy="70" r="12" fill="none" stroke="var(--brand-2)" strokeWidth="1.5" />
        <circle cx="28" cy="70" r="4" fill="var(--brand-2)" />
        <circle cx="86" cy="80" r="6" fill="none" stroke="var(--primary)" strokeWidth="1.5" />
        <path d="M44 50 L34 62 M70 58 L82 75" stroke="var(--muted-foreground)" strokeWidth="1" />
      </svg>
      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-sm text-muted-foreground">{today}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">{t("dashboard.welcome", { name: first })}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("dashboard.welcomeSub")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {actions.map(({ href, label, Icon }, i) => (
            <Link
              key={href}
              href={href}
              className={cn(
                "lift inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium",
                i === 0 ? "border-transparent bg-primary text-primary-foreground" : "bg-card/80 backdrop-blur"
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

/**
 * Getting started: the first four things a lab does, each ticked off by what's
 * in the database. The next one stands out and has the button; the rest are
 * still a click away, in any order.
 */
export async function SetupChecklist({ steps }: { steps: SetupStep[] }) {
  const t = await getT();
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done)?.key;
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">{t("dashboard.setup.title")}</h2>
          <div className="flex items-center gap-3">
            <div
              className="h-1.5 w-40 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={steps.length}
              aria-valuenow={done}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-[var(--brand-2)] transition-[width] duration-700 rtl:bg-gradient-to-l"
                style={{ width: `${(done / steps.length) * 100}%` }}
              />
            </div>
            <span className="text-xs text-muted-foreground">
              {t("dashboard.setup.progress", { done, total: steps.length })}
            </span>
          </div>
        </div>
        <SetupHideButton />
      </div>

      <ol className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, i) => {
          const isNext = step.key === next;
          return (
            <li key={step.key}>
              <Link
                href={step.href}
                className={cn(
                  "lift group flex h-full flex-col gap-3 rounded-xl border p-4",
                  isNext && "border-primary/50 bg-primary/[0.06] ring-1 ring-primary/20",
                  step.done && "bg-muted/30"
                )}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                      step.done
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : isNext
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                    )}
                  >
                    {step.done ? <Check className="size-4" aria-hidden /> : t.num(i + 1)}
                  </span>
                  <span
                    className={cn(
                      "text-sm font-medium",
                      step.done && "text-muted-foreground line-through decoration-muted-foreground/40"
                    )}
                  >
                    {t(`dashboard.setup.steps.${step.key}.title`)}
                  </span>
                </div>
                {!step.done && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {t(`dashboard.setup.steps.${step.key}.hint`)}
                  </p>
                )}
                {isNext && (
                  <span className="mt-auto inline-flex items-center gap-1 self-start rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
                    {t("dashboard.setup.next")}
                    <ArrowUpRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

type Waiting = {
  toApprove: number;
  toPrepare: number;
  readyForMe: number;
  out: number;
  expired: number;
  low: number;
  expiring: number;
};

/** The things that need this person, as tiles — or a quiet "all clear". */
export async function WaitingOnYou({ waiting }: { waiting: Waiting }) {
  const t = await getT();
  const tiles = [
    { n: waiting.toApprove, label: t("dashboard.waiting.toApprove"), href: "/biobank", Icon: Stamp, tone: "sky" },
    { n: waiting.readyForMe, label: t("dashboard.waiting.readyForMe"), href: "/biobank", Icon: PackageCheck, tone: "emerald" },
    { n: waiting.toPrepare, label: t("dashboard.waiting.toPrepare"), href: "/biobank", Icon: HandHelping, tone: "indigo" },
    { n: waiting.out, label: t("dashboard.waiting.out"), href: "/notifications", Icon: PackageX, tone: "red" },
    { n: waiting.expired, label: t("dashboard.waiting.expired"), href: "/notifications", Icon: TimerOff, tone: "red" },
    { n: waiting.low, label: t("dashboard.waiting.low"), href: "/inventory", Icon: AlertTriangle, tone: "amber" },
    { n: waiting.expiring, label: t("dashboard.waiting.expiring"), href: "/notifications", Icon: CalendarClock, tone: "amber" },
  ].filter((x) => x.n > 0);

  const TONE: Record<string, string> = {
    sky: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
    emerald: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    indigo: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
    red: "bg-red-500/10 text-red-700 dark:text-red-300",
    amber: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  };

  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-muted-foreground">{t("dashboard.waiting.title")}</h2>
      {tiles.length === 0 ? (
        <div className="flex items-center gap-4 rounded-xl border bg-card px-5 py-4">
          <span className="flex size-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
            <CheckCheck className="size-5" />
          </span>
          <div>
            <p className="font-medium">{t("dashboard.waiting.clear")}</p>
            <p className="text-sm text-muted-foreground">{t("dashboard.waiting.clearHint")}</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map(({ n, label, href, Icon, tone }) => (
            <Link
              key={label}
              href={href}
              // A lone tile takes the full row on phones rather than half of it.
              className={cn("lift group flex items-center gap-3 rounded-xl border bg-card p-4", tiles.length === 1 && "max-lg:col-span-2")}
            >
              <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", TONE[tone])}>
                <Icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-2xl font-semibold leading-none tracking-tight tabular-nums">{t.num(n)}</span>
                <span className="mt-1 line-clamp-2 block text-sm text-muted-foreground">{label}</span>
              </span>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-foreground rtl:-scale-x-100" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

type Health = { out: number; expired: number; low: number; expiring: number; ok: number; untracked: number };

/**
 * A big count on a tile. Zero is drawn as a quiet dash: a large Persian zero
 * (۰) is a small round dot and reads as a bullet, not a number.
 */
export async function Count({ n }: { n: number }) {
  const t = await getT();
  if (n !== 0) return <>{t.num(n)}</>;
  return (
    <span className="text-muted-foreground/50" title={t.num(0)}>
      <span aria-hidden>—</span>
      <span className="sr-only">{t.num(0)}</span>
    </span>
  );
}

/** Every stock item in one bar, coloured by how it's doing, and the worst of them by name. */
export async function StockHealth({
  health,
  attention,
  stockTypes,
  canWrite,
  className,
}: {
  health: Health;
  /** Record types that track stock: what to offer when there's none yet. */
  stockTypes: StockType[];
  canWrite: boolean;
  attention: { name: string; href: string; kind: "out" | "expired" | "low" | "expiring"; quantity: string; unit: string }[];
  className?: string;
}) {
  const t = await getT();
  const parts = [
    { key: "out", n: health.out, color: "bg-red-500", label: t("dashboard.health.out") },
    { key: "expired", n: health.expired, color: "bg-rose-700", label: t("dashboard.health.expired") },
    { key: "low", n: health.low, color: "bg-amber-500", label: t("dashboard.health.low") },
    { key: "expiring", n: health.expiring, color: "bg-yellow-400", label: t("dashboard.health.expiring") },
    { key: "ok", n: health.ok, color: "bg-emerald-500", label: t("dashboard.health.ok") },
    { key: "untracked", n: health.untracked, color: "bg-muted-foreground/25", label: t("dashboard.health.untracked") },
  ];
  const total = parts.reduce((s, p) => s + p.n, 0);
  // Records nobody has counted yet (tubes, mostly) say nothing about health:
  // they're in the legend, not the bar.
  const counted = total - health.untracked;
  const healthy = total ? Math.round((health.ok / Math.max(1, total - health.untracked)) * 100) : 0;
  const BADGE: Record<string, string> = {
    out: "bg-red-500/10 text-red-700 dark:text-red-300",
    expired: "bg-rose-500/10 text-rose-700 dark:text-rose-300",
    low: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
    expiring: "bg-yellow-500/15 text-yellow-800 dark:text-yellow-200",
  };

  return (
    <Card className={className}>
      <CardHeader className="flex-row items-baseline justify-between space-y-0">
        <CardTitle className="text-base">{t("dashboard.health.title")}</CardTitle>
        {total > 0 && (
          <span className="text-sm text-muted-foreground">
            <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">{t.pct(healthy / 100)}</span>{" "}
            {t("dashboard.health.healthy")}
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-5">
        {total === 0 ? (
          <InventoryEmpty compact types={stockTypes} canWrite={canWrite} />
        ) : (
          <>
            <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={t("dashboard.health.title")}>
              {parts
                .filter((p) => p.n > 0 && p.key !== "untracked")
                .map((p) => (
                  <div key={p.key} className={cn("h-full", p.color)} style={{ width: `${(p.n / Math.max(1, counted)) * 100}%` }} title={`${p.label}: ${p.n}`} />
                ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              {parts
                .filter((p) => p.n > 0)
                .map((p) => (
                  <span key={p.key} className="flex items-center gap-1.5">
                    <span className={cn("size-2.5 rounded-full", p.color)} />
                    {p.label} <span className="font-medium text-foreground tabular-nums">{t.num(p.n)}</span>
                  </span>
                ))}
            </div>
            {attention.length > 0 ? (
              <ul className="divide-y rounded-lg border text-sm">
                {attention.map((a) => (
                  <li key={a.href} className="flex items-center gap-3 px-3 py-2">
                    <Link href={a.href} className="min-w-0 flex-1 truncate hover:underline">
                      {a.name}
                    </Link>
                    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", BADGE[a.kind])}>
                      {t(`dashboard.health.${a.kind}`)} · <Amount value={Number(a.quantity)} unit={a.unit} />
                    </span>
                    {(a.kind === "out" || a.kind === "low") && (
                      <Link href="/purchasing" className="shrink-0 text-xs text-primary hover:underline">
                        {t("dashboard.requestMore")}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">{t("dashboard.allAbove")}</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Each freezer and how full its boxes are. */
export async function Freezers({ freezers, className }: { freezers: FreezerSummary[]; className?: string }) {
  const t = await getT();
  return (
    <Card className={className}>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">{t("dashboard.freezers.title")}</CardTitle>
        <Link href="/locations" className="text-xs text-primary hover:underline">
          {t("dashboard.freezers.all")}
        </Link>
      </CardHeader>
      <CardContent>
        {freezers.length === 0 ? (
          <EmptyState compact art="box" title={t("storage.none")} />
        ) : (
          <ul className="space-y-3">
            {freezers.map((f) => {
              const fill = f.wells ? f.used / f.wells : 0;
              return (
                <li key={f.id}>
                  <Link href={`/locations?id=${f.id}`} className="group block rounded-lg p-2 -m-2 transition-colors hover:bg-muted/50">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--brand-2)_14%,transparent)] text-[var(--brand-2)]">
                        <Snowflake className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-sm font-medium">{f.name}</p>
                          {f.wells > 0 && <span className="text-xs tabular-nums text-muted-foreground">{t.pct(fill)}</span>}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {f.wells > 0
                            ? t("dashboard.freezers.summary", { boxes: f.boxes, used: f.used, wells: f.wells })
                            : t("storage.itemsInside", { count: f.items })}
                        </p>
                      </div>
                    </div>
                    {f.wells > 0 && (
                      <div className="ms-12 mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            fill > 0.9 ? "bg-red-500" : fill > 0.75 ? "bg-amber-500" : "bg-gradient-to-r from-[var(--brand-2)] to-primary"
                          )}
                          style={{ width: `${Math.max(fill * 100, fill > 0 ? 3 : 0)}%` }}
                        />
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
