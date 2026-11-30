"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { bellAction, markReadAction } from "@/app/(app)/notifications/actions";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";
import type { NotificationKind } from "@/db/schema/lims";

export interface BellItem {
  id: string;
  kind: NotificationKind;
  message: string;
  href: string;
  read: boolean;
}

const DOT: Record<BellItem["kind"], string> = {
  expired: "bg-red-500",
  out_of_stock: "bg-red-500",
  expiring: "bg-amber-500",
  low_stock: "bg-amber-500",
  request_approval: "bg-sky-500",
  request_new: "bg-sky-500",
  request_update: "bg-emerald-500",
};

/** Header bell: unread alarm count, the latest open alarms, and a way through to all of them. */
export function NotificationBell(props: { unread: number; items: BellItem[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useT();
  const [pending, startTransition] = useTransition();

  // The layout's copy is only fresh on a full load, so the bell asks for
  // itself: on each page change, when the tab comes back, and every 30 s
  // while it's in view. A newer layout copy (after a refresh) wins too.
  const [live, setLive] = useState(props);
  const [fromLayout, setFromLayout] = useState(props);
  if (fromLayout !== props) {
    setFromLayout(props);
    setLive(props);
  }
  const { unread, items } = live;

  const poll = useCallback(async () => {
    if (document.visibilityState !== "visible" || !navigator.onLine) return;
    const result = await bellAction().catch(() => null);
    if (result?.value) setLive(result.value);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(poll, 30_000);
    const onVisible = () => void poll();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [poll]);

  useEffect(() => {
    // Moving to another page: the layout didn't re-render, so look now.
    // (The state is set after a server round trip, not synchronously.)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void poll();
  }, [pathname, poll]);

  function open(item: BellItem) {
    startTransition(async () => {
      if (!item.read) await markReadAction([item.id]);
      router.push(item.href);
      void poll();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? t("alerts.bell.labelUnread", { count: unread }) : t("alerts.bell.label")}
        >
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white">
              {unread > 99 ? "99+" : new Intl.NumberFormat(t.locale === "fa" ? "fa-IR" : "en").format(unread)}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between">
          <DropdownMenuLabel>{t("alerts.bell.title")}</DropdownMenuLabel>
          {unread > 0 && (
            <button
              type="button"
              disabled={pending}
              className="px-2 text-xs text-muted-foreground hover:underline"
              onClick={() =>
                startTransition(async () => {
                  await markReadAction();
                  router.refresh();
                  await poll();
                })
              }
            >
              {t("alerts.bell.markAllRead")}
            </button>
          )}
        </div>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            {t("alerts.bell.empty")}
          </p>
        ) : (
          items.map((item) => (
            <DropdownMenuItem
              key={item.id}
              className="items-start gap-2"
              onSelect={(e) => {
                e.preventDefault();
                open(item);
              }}
            >
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[item.kind])} />
              <span className={cn("text-sm", item.read && "text-muted-foreground")}>
                {item.message}
              </span>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/notifications" className="justify-center text-sm">
            {t("alerts.bell.openCenter")}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
