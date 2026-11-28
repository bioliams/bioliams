import "server-only";
import type { Locale } from "@/i18n/config";

/**
 * Who this install is run for, when it's run for someone: their name, logo
 * and website, shown on the sign-in page and in the sidebar so people know
 * whose BioLIMS they're in. Unset on a generic install, which shows nothing.
 *
 *   DEPLOYMENT_NAME / DEPLOYMENT_NAME_FA   organisation name, per language
 *   DEPLOYMENT_LOGO                        wide logo, a path under public/ or a URL
 *   DEPLOYMENT_ICON                        square mark for the sidebar (optional)
 *   DEPLOYMENT_URL                         their website (optional)
 */
export interface Deployment {
  name: string;
  logo: string | null;
  icon: string | null;
  url: string | null;
}

export function deploymentFor(locale: Locale): Deployment | null {
  const en = process.env.DEPLOYMENT_NAME?.trim();
  const fa = process.env.DEPLOYMENT_NAME_FA?.trim();
  const name = (locale === "fa" ? fa || en : en || fa) ?? "";
  if (!name) return null;
  return {
    name,
    logo: process.env.DEPLOYMENT_LOGO?.trim() || null,
    icon: process.env.DEPLOYMENT_ICON?.trim() || process.env.DEPLOYMENT_LOGO?.trim() || null,
    url: process.env.DEPLOYMENT_URL?.trim() || null,
  };
}
