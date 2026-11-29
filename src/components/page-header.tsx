import { cn } from "@/lib/utils";

/**
 * Every page's title block, on its own paper.
 *
 * Titles and toolbars floating directly on the grey canvas looked unfinished
 * next to the carded tables; this puts them on the same white surface. Filters
 * passed as children join the card under a hairline, so a page reads as one
 * coherent header instead of scattered rows.
 */
export function PageHeader({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative overflow-hidden rounded-xl border border-border/70 bg-card shadow-[var(--shadow-soft)]", className)}>
      <div className="brand-rule absolute inset-x-0 top-0 h-[3px] opacity-80" aria-hidden />
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-5 sm:pb-4 sm:pt-5">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
          {description && (
            <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && (
        <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">{children}</div>
      )}
    </div>
  );
}
