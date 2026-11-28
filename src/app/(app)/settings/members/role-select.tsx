"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useT } from "@/i18n/client";
import { setMemberRoleAction } from "./actions";

export interface RoleChoice {
  value: string;
  label: string;
  description: string;
}

export function RoleSelect({
  memberId,
  role,
  options,
  disabled,
}: {
  memberId: string;
  role: string;
  options: RoleChoice[];
  disabled?: boolean;
}) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const label = (value: string) => options.find((o) => o.value === value)?.label ?? value;

  if (disabled) return <span className="text-sm">{label(role)}</span>;

  return (
    <select
      value={role}
      disabled={pending}
      aria-label={t("settings.members.role")}
      className="h-8 rounded-md border bg-background px-2 text-sm"
      onChange={(e) => {
        const next = e.target.value;
        startTransition(async () => {
          const result = await setMemberRoleAction(memberId, next);
          if (result.error) {
            toast.error(result.error);
            return;
          }
          toast.success(t("settings.members.roleChanged", { role: label(next) }));
          router.refresh();
        });
      }}
    >
      {/* A role deleted from under someone still shows, so the select isn't blank. */}
      {!options.some((o) => o.value === role) && <option value={role}>{role}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value} title={o.description}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
