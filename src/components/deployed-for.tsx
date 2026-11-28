"use client";

import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";

export interface DeploymentInfo {
  name: string;
  logo: string | null;
  icon: string | null;
  url: string | null;
}

/** "BioLIMS for <org>" — whose install this is, with their logo. */
export function DeployedFor({
  deployment,
  variant,
}: {
  deployment: DeploymentInfo;
  variant: "sign-in" | "sidebar";
}) {
  const t = useT();
  const name = deployment.url ? (
    <a href={deployment.url} target="_blank" rel="noreferrer" className="font-medium text-foreground hover:underline">
      {deployment.name}
    </a>
  ) : (
    <span className="font-medium text-foreground">{deployment.name}</span>
  );

  if (variant === "sidebar") {
    return (
      <div className="flex items-center gap-2 border-t border-sidebar-border px-4 py-3 text-xs text-muted-foreground">
        {deployment.icon && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={deployment.icon} alt="" className="size-7 shrink-0 object-contain" />
        )}
        <span className="min-w-0 leading-snug">
          {t("auth.deployedFor")} {name}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2 text-center">
      {deployment.logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={deployment.logo}
          alt={deployment.name}
          className={cn("h-20 w-auto max-w-xs object-contain")}
        />
      )}
      <p className="text-sm text-muted-foreground">
        {t("auth.deployedFor")} {name}
      </p>
    </div>
  );
}
