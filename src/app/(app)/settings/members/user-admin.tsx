"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, KeyRound, Pencil, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { RoleChoice } from "./role-select";
import { useT } from "@/i18n/client";
import { createUserAction, removeMemberAction, renameMemberAction, resetPasswordAction } from "./actions";

/** The username and password to hand over — shown once, since only a hash is kept. */
function Credentials({ value, onDone }: { value: { username: string; password: string }; onDone: () => void }) {
  const t = useT();
  const text = `${t("auth.username")}: ${value.username}\n${t("auth.password")}: ${value.password}`;
  return (
    <Card className="border-primary/50">
      <CardHeader>
        <CardTitle className="text-base">{t("settings.users.handOver")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <pre className="rounded bg-muted p-3 text-sm" dir="ltr">{text}</pre>
        <p className="text-xs text-muted-foreground">{t("settings.users.onlyOnce")}</p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(text);
              toast.success(t("settings.members.copied"));
            }}
          >
            <Copy className="size-4" />
            {t("settings.users.copy")}
          </Button>
          <Button size="sm" onClick={onDone}>
            {t("settings.apiKeys.done")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function CreateUserForm({ roles }: { roles: RoleChoice[] }) {
  const t = useT();
  const router = useRouter();
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState("member");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await createUserAction({ name, username, role, password });
      if (result.error) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setErrors({});
      setCreated(result.value!);
      setName("");
      setUsername("");
      setPassword("");
      toast.success(t("settings.users.created", { name }));
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {created && <Credentials value={created} onDone={() => setCreated(null)} />}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("settings.users.addTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="nu-name">{t("settings.users.fullName")}</Label>
              <Input id="nu-name" value={name} onChange={(e) => setName(e.target.value)} required />
              {errors.name && <p className="text-xs text-red-600">{errors.name}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-username">{t("auth.username")}</Label>
              <Input
                id="nu-username"
                dir="ltr"
                autoCapitalize="none"
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                placeholder={t("settings.users.usernamePlaceholder")}
                required
              />
              {errors.username && <p className="text-xs text-red-600">{errors.username}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-role">{t("settings.members.role")}</Label>
              <select
                id="nu-role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              >
                {roles.map((r) => (
                  <option key={r.value} value={r.value} title={r.description}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="nu-password">{t("settings.users.passwordOptional")}</Label>
              <Input
                id="nu-password"
                dir="ltr"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("settings.users.generated")}
              />
              {errors.password && <p className="text-xs text-red-600">{errors.password}</p>}
            </div>
            <Button type="submit" disabled={pending}>
              {pending ? t("common.saving") : t("settings.users.create")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

/** Reset password and remove, for one member row. */
export function MemberActions({ memberId, name }: { memberId: string; name: string }) {
  const t = useT();
  const router = useRouter();
  const [mode, setMode] = useState<"reset" | "remove" | "rename" | null>(null);
  const [password, setPassword] = useState("");
  const [newName, setNewName] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ username: string; password: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function close() {
    setMode(null);
    setPassword("");
    setError(null);
    setResult(null);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      if (mode === "rename") {
        const r = await renameMemberAction(memberId, newName);
        if (r.error) {
          setError(r.fieldErrors?.name ?? r.error);
          return;
        }
        toast.success(t("settings.users.renamed", { name: newName }));
        close();
        router.refresh();
        return;
      }
      if (mode === "reset") {
        const r = await resetPasswordAction(memberId, password);
        if (r.error) {
          setError(r.fieldErrors?.password ?? r.error);
          return;
        }
        setResult(r.value!);
      } else {
        const r = await removeMemberAction(memberId);
        if (r.error) {
          setError(r.error);
          return;
        }
        toast.success(t("settings.users.removed", { name }));
        close();
        router.refresh();
      }
    });
  }

  return (
    <>
      <div className="flex justify-end gap-1">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setNewName(name);
            setMode("rename");
          }}
          aria-label={t("settings.users.rename")}
          title={t("settings.users.rename")}
        >
          <Pencil className="size-4" />
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setMode("reset")} title={t("settings.users.reset")}>
          <KeyRound className="size-4" />
          <span className="sr-only sm:not-sr-only">{t("settings.users.reset")}</span>
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setMode("remove")} aria-label={t("settings.users.remove")}>
          <UserMinus className="size-4" />
        </Button>
      </div>
      <Dialog open={mode !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {mode === "rename"
                ? t("settings.users.renameTitle", { name })
                : mode === "reset"
                  ? t("settings.users.resetTitle", { name })
                  : t("settings.users.removeTitle", { name })}
            </DialogTitle>
            <DialogDescription>
              {mode === "rename"
                ? t("settings.users.renameDesc")
                : mode === "reset"
                  ? t("settings.users.resetDesc")
                  : t("settings.users.removeDesc")}
            </DialogDescription>
          </DialogHeader>
          {result ? (
            <Credentials value={result} onDone={close} />
          ) : (
            <form onSubmit={submit} className="space-y-3">
              {mode === "rename" && (
                <div className="space-y-1.5">
                  <Label htmlFor={`name-${memberId}`}>{t("settings.users.fullName")}</Label>
                  <Input
                    id={`name-${memberId}`}
                    dir="auto"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                  />
                </div>
              )}
              {mode === "reset" && (
                <div className="space-y-1.5">
                  <Label htmlFor={`pw-${memberId}`}>{t("settings.users.newPassword")}</Label>
                  <Input
                    id={`pw-${memberId}`}
                    dir="ltr"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t("settings.users.generated")}
                  />
                </div>
              )}
              {error && <p className="text-sm text-red-600">{error}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" disabled={pending} variant={mode === "remove" ? "destructive" : "default"}>
                  {mode === "rename"
                    ? t("common.save")
                    : mode === "reset"
                      ? t("settings.users.resetConfirm")
                      : t("settings.users.remove")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
