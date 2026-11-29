import { getT } from "@/i18n/server";
import { formatDateTime } from "@/i18n/format";
import { requireOrg } from "@/lib/tenant";
import { countAudit, listAudit } from "@/lib/services/audit";
import { Pager } from "@/components/pager";
import { PAGE_SIZE } from "@/lib/pagination";
import { summariseAudit, actionLabel } from "@/lib/audit-summary";
import { PageHeader } from "@/components/page-header";
import { ActorChip } from "@/components/actor-chip";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const ctx = await requireOrg();
  const t = await getT();
  const total = await countAudit(ctx.orgId);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // A page past the end (the log shrank, or a hand-typed URL) shows the last one.
  const page = Math.min(pages, Math.max(1, Number((await searchParams).page) || 1));
  const entries = await listAudit(ctx.orgId, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE });

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("audit.page.title")}
        description={
          total > 0
            ? `${t("audit.page.description")} ${t("audit.page.range", {
                from: (page - 1) * PAGE_SIZE + 1,
                to: (page - 1) * PAGE_SIZE + entries.length,
                total,
                count: total,
              })}`
            : t("audit.page.description")
        }
      />

      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-[var(--shadow-soft)]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("audit.page.when")}</TableHead>
              <TableHead>{t("audit.page.who")}</TableHead>
              <TableHead>{t("audit.page.what")}</TableHead>
              <TableHead>{t("audit.page.target")}</TableHead>
              <TableHead>{t("audit.page.details")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.map(({ entry, actorName, actorImage }) => (
              <TableRow key={entry.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {formatDateTime(entry.createdAt, t.locale)}
                </TableCell>
                <TableCell>
                  <ActorChip name={actorName ?? t("audit.page.apiKey")} image={actorImage} />
                </TableCell>
                <TableCell title={entry.action}>{actionLabel(entry.action, t)}</TableCell>
                <TableCell>{entry.targetLabel ?? entry.targetId}</TableCell>
                <TableCell className="text-muted-foreground">
                  {summariseAudit(entry.action, entry.diff, t) || "—"}
                </TableCell>
              </TableRow>
            ))}
            {entries.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  {t("audit.page.empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Pager page={page} pages={pages} href={(n) => (n <= 1 ? "/settings/audit" : `/settings/audit?page=${n}`)} />
    </div>
  );
}
