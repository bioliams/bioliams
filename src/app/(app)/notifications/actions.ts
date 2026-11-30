"use server";

import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/tenant";
import {
  countUnread,
  describeNotification,
  listNotifications,
  markRead,
  notificationHref,
} from "@/lib/services/notifications";
import { getT } from "@/i18n/server";
import type { BellItem } from "@/components/notification-bell";
import { type ActionResult, actionError } from "@/lib/action-result";

/** Mark the given alarms read, or all of them when no ids are passed. */
export async function markReadAction(ids?: string[]): Promise<ActionResult> {
  const ctx = await requireOrg();
  try {
    await markRead(ctx.orgId, ctx.userId, ctx.projectIds, ids);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return actionError(err);
  }
}

/**
 * What the header bell shows, fetched by the bell itself. The bell lives in
 * the app layout, which Next.js keeps as-is between pages, so without this a
 * new request only rang after a full reload.
 */
export async function bellAction(): Promise<ActionResult<{ unread: number; items: BellItem[] }>> {
  const ctx = await requireOrg();
  try {
    const t = await getT();
    const [unread, recent] = await Promise.all([
      countUnread(ctx.orgId, ctx.userId, ctx.projectIds),
      listNotifications(ctx.orgId, ctx.userId, ctx.projectIds, { open: true, limit: 8 }),
    ]);
    return {
      ok: true,
      value: {
        unread,
        items: recent.map((n) => ({
          id: n.id,
          kind: n.kind,
          message: describeNotification(n, t),
          href: notificationHref(n),
          read: n.read,
        })),
      },
    };
  } catch (err) {
    return actionError(err);
  }
}
