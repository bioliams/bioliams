"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { changeOwnPasswordAction } from "../members/actions";
import { useT } from "@/i18n/client";

export function PasswordForm() {
  const t = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next !== again) {
      setErrors({ again: t("settings.password.mismatch") });
      return;
    }
    startTransition(async () => {
      const result = await changeOwnPasswordAction(current, next);
      if (result.error) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setErrors({});
      setCurrent("");
      setNext("");
      setAgain("");
      toast.success(t("settings.password.changed"));
    });
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, auto: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="password" dir="ltr" autoComplete={auto} value={value} onChange={(e) => set(e.target.value)} required />
      {errors[id] && <p className="text-xs text-red-600">{errors[id]}</p>}
    </div>
  );

  return (
    <div className="space-y-4">
      <PageHeader title={t("settings.password.title")} description={t("settings.password.description")} />
      <Card className="max-w-md">
        <CardContent className="pt-6">
          <form onSubmit={submit} className="space-y-3">
            {field("current", t("settings.password.current"), current, setCurrent, "current-password")}
            {field("next", t("settings.password.next"), next, setNext, "new-password")}
            {field("again", t("settings.password.again"), again, setAgain, "new-password")}
            <Button type="submit" disabled={pending}>
              {pending ? t("common.saving") : t("settings.password.save")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
