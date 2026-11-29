"use client";

import { useTransition } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { hideSetupAction } from "./setup-actions";

export function SetupHideButton() {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={t("dashboard.setup.hideLabel")}
      onClick={() => start(() => hideSetupAction())}
      className="text-muted-foreground"
    >
      <X className="size-4" />
      {t("dashboard.setup.hide")}
    </Button>
  );
}
