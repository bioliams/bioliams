"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * A thin bar along the top while a page is on its way. The page you're on
 * stays put until the next one is ready, so a fast page swaps with no flash
 * at all; the bar only appears if the wait is long enough to notice.
 *
 * Next has no router events, so a click on an in-app link starts it and the
 * URL changing ends it.
 */
export function NavProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setState("loading");
        // If the page never arrives (an error, a cancelled click), don't
        // leave a bar creeping across the top forever.
        timer.current = setTimeout(() => setState("idle"), 15000);
      }, 150);
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    // From the first in-app navigation on, pages swap quietly: the entrance
    // animation is for opening the app, not for every click.
    document.documentElement.dataset.navigated = "1";
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    // The URL is the router's state, outside React: this syncs the bar to it.
    // Finishing a bar nobody saw would only flash it, so that goes to idle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState((s) => (s === "loading" ? "done" : "idle"));
    const t = setTimeout(() => setState("idle"), 300);
    return () => clearTimeout(t);
  }, [pathname, searchParams]);

  if (state === "idle") return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5">
      <div
        className={
          state === "loading"
            ? "nav-progress h-full bg-gradient-to-r from-primary to-[var(--brand-2)] rtl:bg-gradient-to-l"
            : "h-full w-full bg-primary opacity-0 transition-opacity duration-300"
        }
      />
    </div>
  );
}
