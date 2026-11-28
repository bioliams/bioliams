"use client";

import { createContext, useCallback, useContext } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/action-result";
import { enqueue, isNetworkError, queuedFor, type OfflineKind } from "@/lib/offline-queue";
import { consumeInventoryAction } from "@/app/(app)/inventory/actions";
import {
  custodyAction,
  discardStockAction,
  returnStockAction,
  transferAction,
} from "@/app/(app)/t/[slug]/[displayId]/stock-actions";
import { createEntityAction, updateEntityAction } from "@/app/(app)/t/[slug]/actions";
import { saveResultsAction } from "@/app/(app)/results/actions";
import { createBiobankRequestAction, setBiobankStatusAction } from "@/app/(app)/biobank/actions";
import { useT } from "@/i18n/client";

/**
 * Every change that can be made offline, by kind. Queued entries store the
 * kind and arguments, never a function, so they survive reloads and app
 * updates and are replayed through whatever the current action is.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ACTIONS: Record<OfflineKind, (...args: any[]) => Promise<ActionResult<unknown>>> = {
  consume: consumeInventoryAction,
  discard: discardStockAction,
  return: returnStockAction,
  transfer: transferAction,
  custody: custodyAction,
  createEntity: createEntityAction,
  updateEntity: updateEntityAction,
  saveResults: saveResultsAction,
  biobankRequest: createBiobankRequestAction,
  biobankStatus: setBiobankStatusAction,
};

export function runQueued(kind: OfflineKind, args: unknown[]) {
  return ACTIONS[kind](...args);
}

const UserContext = createContext<string | null>(null);

/** Who's signed in, so offline changes are filed under the right person. */
export function OfflineProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  return <UserContext.Provider value={userId}>{children}</UserContext.Provider>;
}

export type OfflineResult<T> = ActionResult<T> & { queued?: boolean };

/**
 * Run a change now if there's a connection, or keep it on this device and
 * send it later if there isn't. Callers treat `queued` as done-for-now: close
 * the form, and don't expect the page to show the change until it's sent.
 */
export function useOfflineAction() {
  const userId = useContext(UserContext);
  const t = useT();

  return useCallback(
    async <T,>(kind: OfflineKind, args: unknown[], label: string): Promise<OfflineResult<T>> => {
      const queue = (): OfflineResult<T> => {
        if (!userId) return { error: t("offline.unavailable") };
        enqueue(userId, kind, args, label);
        toast.success(t("offline.savedHere", { what: label }), { description: t("offline.queuedHelp") });
        return { ok: true, queued: true };
      };
      // Offline, or earlier changes still waiting: queue, so order is kept.
      if (!navigator.onLine || (userId && queuedFor(userId).length > 0)) return queue();
      try {
        return (await runQueued(kind, args)) as OfflineResult<T>;
      } catch (err) {
        if (isNetworkError(err)) return queue();
        throw err;
      }
    },
    [userId, t]
  );
}
