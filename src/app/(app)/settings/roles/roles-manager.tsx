"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Minus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CAPABILITY_LIST, CUSTOM_PREFIX, type Capability } from "@/lib/permissions";
import { deleteRoleAction, saveRoleAction } from "../members/actions";
import { useT } from "@/i18n/client";

interface Row {
  value: string;
  label: string;
  description: string;
  capabilities: Capability[];
  custom: boolean;
  holders: number;
}

type Draft = { id: string | null; name: string; description: string; capabilities: Capability[] };

/**
 * The lab's roles: the built-in ones for reference, and the ones the lab made
 * — each a name plus the permissions it grants.
 */
export function RolesManager({ roles, canManage }: { roles: Row[]; canManage: boolean }) {
  const t = useT();
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function open(row: Row | null) {
    setErrors({});
    setDraft(
      row
        ? { id: row.value.slice(CUSTOM_PREFIX.length), name: row.label, description: row.description, capabilities: row.capabilities }
        : { id: null, name: "", description: "", capabilities: ["records:write"] }
    );
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    startTransition(async () => {
      const result = await saveRoleAction(draft.id, draft);
      if (result.error) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      toast.success(t("settings.roles.saved", { name: draft.name }));
      setDraft(null);
      router.refresh();
    });
  }

  function remove() {
    if (!deleting) return;
    startTransition(async () => {
      const result = await deleteRoleAction(deleting.value.slice(CUSTOM_PREFIX.length));
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(t("settings.roles.deleted", { name: deleting.label }));
      setDeleting(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("settings.roles.title")}
        description={t("settings.roles.description")}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/settings/members">{t("settings.roles.toMembers")}</Link>
            </Button>
            {canManage && (
              <Button size="sm" onClick={() => open(null)}>
                {t("settings.roles.new")}
              </Button>
            )}
          </div>
        }
      />

      <div className="overflow-x-auto rounded-xl border border-border/70 bg-card shadow-[var(--shadow-soft)]">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-xs">
            <tr>
              <th className="px-3 py-2 text-start font-medium">{t("settings.roles.role")}</th>
              {CAPABILITY_LIST.map((c) => (
                <th key={c} className="px-2 py-2 text-center font-medium" title={t(`settings.roles.caps.${capKey(c)}.desc`)}>
                  {t(`settings.roles.caps.${capKey(c)}.label`)}
                </th>
              ))}
              <th className="px-3 py-2 text-center font-medium">{t("settings.roles.holders")}</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y">
            {roles.map((r) => (
              <tr key={r.value}>
                <td className="px-3 py-2">
                  <span className="font-medium">{r.label}</span>{" "}
                  {!r.custom && <Badge variant="outline" className="ms-1 text-[10px]">{t("settings.roles.builtIn")}</Badge>}
                  {r.description && <p className="text-xs text-muted-foreground">{r.description}</p>}
                </td>
                {CAPABILITY_LIST.map((c) => (
                  <td key={c} className="px-2 py-2 text-center">
                    {r.capabilities.includes(c) ? (
                      <Check className="mx-auto size-4 text-emerald-600" aria-label={t("settings.roles.yes")} />
                    ) : (
                      <Minus className="mx-auto size-4 text-muted-foreground/40" aria-label={t("settings.roles.no")} />
                    )}
                  </td>
                ))}
                <td className="px-3 py-2 text-center tabular-nums">{r.holders}</td>
                <td className="px-2 py-2 text-end whitespace-nowrap">
                  {canManage && r.custom && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => open(r)}>
                        {t("common.edit")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDeleting(r)}>
                        {t("common.delete")}
                      </Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t("settings.roles.readNote")}</p>

      <Dialog open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{draft?.id ? t("settings.roles.edit") : t("settings.roles.new")}</DialogTitle>
            <DialogDescription>{t("settings.roles.dialogHelp")}</DialogDescription>
          </DialogHeader>
          {draft && (
            <form onSubmit={save} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="role-name">
                  {t("settings.roles.name")}
                  <span className="ms-0.5 text-red-600">*</span>
                </Label>
                <Input
                  id="role-name"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={t("settings.roles.namePlaceholder")}
                  required
                />
                {errors.name && <p className="text-xs text-red-600">{errors.name}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="role-desc">{t("settings.roles.descLabel")}</Label>
                <Textarea
                  id="role-desc"
                  rows={2}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">{t("settings.roles.permissions")}</legend>
                {CAPABILITY_LIST.map((c) => {
                  const on = draft.capabilities.includes(c);
                  return (
                    <label key={c} className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2 hover:bg-muted/40">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4"
                        checked={on}
                        onChange={() =>
                          setDraft({
                            ...draft,
                            capabilities: on
                              ? draft.capabilities.filter((x) => x !== c)
                              : [...draft.capabilities, c],
                          })
                        }
                      />
                      <span>
                        <span className="block text-sm font-medium">{t(`settings.roles.caps.${capKey(c)}.label`)}</span>
                        <span className="block text-xs text-muted-foreground">
                          {t(`settings.roles.caps.${capKey(c)}.desc`)}
                        </span>
                      </span>
                    </label>
                  );
                })}
                <p className="text-xs text-muted-foreground">{t("settings.roles.readNote")}</p>
              </fieldset>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDraft(null)}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending ? t("common.saving") : t("common.save")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("settings.roles.deleteTitle", { name: deleting?.label ?? "" })}</DialogTitle>
            <DialogDescription>
              {deleting?.holders
                ? t("settings.roles.stillHeld", { count: deleting.holders })
                : t("settings.roles.deleteDesc")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" disabled={pending || Boolean(deleting?.holders)} onClick={remove}>
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** "records:write" → "records_write", the dictionary key. */
function capKey(c: Capability) {
  return c.replace(":", "_") as "records_write";
}
