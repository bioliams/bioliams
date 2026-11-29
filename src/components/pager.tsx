import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getT } from "@/i18n/server";
import { cn } from "@/lib/utils";

/**
 * Previous / next as plain links, for server-rendered lists: they work before
 * the page's scripts load, and the next page is fetched ahead of the click.
 * `href(n)` builds the URL for page n, keeping whatever else is in the query.
 */
export async function Pager({
  page,
  pages,
  href,
}: {
  page: number;
  pages: number;
  href: (page: number) => string;
}) {
  const t = await getT();
  if (pages <= 1) return null;
  const item = "inline-flex h-8 items-center gap-1 rounded-lg border bg-card px-3 text-sm font-medium transition-colors";
  const off = "pointer-events-none opacity-40";
  return (
    <nav className="flex items-center justify-between gap-3 print:hidden" aria-label={t("common.pageOf", { page, pages })}>
      <p className="text-sm text-muted-foreground">{t("common.pageOf", { page, pages })}</p>
      <div className="flex gap-2">
        <Link
          href={href(page - 1)}
          aria-disabled={page <= 1}
          tabIndex={page <= 1 ? -1 : undefined}
          className={cn(item, "hover:bg-muted", page <= 1 && off)}
        >
          {/* Arrows point the way the page turns, which flips in right-to-left. */}
          <ChevronLeft className="size-4 rtl:-scale-x-100" aria-hidden />
          {t("common.previous")}
        </Link>
        <Link
          href={href(page + 1)}
          aria-disabled={page >= pages}
          tabIndex={page >= pages ? -1 : undefined}
          className={cn(item, "hover:bg-muted", page >= pages && off)}
        >
          {t("common.next")}
          <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden />
        </Link>
      </div>
    </nav>
  );
}
