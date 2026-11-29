import { Loader2Icon } from "lucide-react";

/**
 * Shown while a dialog's code is still downloading. Dialogs load on first
 * use, and on a slow connection that can take seconds — without this, the
 * button looks like it did nothing and people click again.
 */
export function DialogLoading() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] animate-in fade-in-0">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-card shadow-lg ring-1 ring-border/70">
        <Loader2Icon className="size-5 animate-spin text-primary" aria-hidden />
      </span>
    </div>
  );
}
