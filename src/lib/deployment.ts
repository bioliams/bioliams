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

const HEX = /^#[0-9a-f]{3,8}$/i;

/**
 * The deployment's brand colour for buttons, links and highlights, as CSS
 * that overrides the theme — or null to keep BioLIMS blue.
 *
 *   DEPLOYMENT_ACCENT        light mode; white text sits on it, so pick a
 *                            shade dark enough to read (4.5:1 or better)
 *   DEPLOYMENT_ACCENT_DARK   dark mode; dark text sits on it, so a lighter shade
 */
export function deploymentAccentCss(): string | null {
  const light = process.env.DEPLOYMENT_ACCENT?.trim();
  const dark = process.env.DEPLOYMENT_ACCENT_DARK?.trim() || light;
  if (!light || !HEX.test(light) || !dark || !HEX.test(dark)) return null;
  // The active sidebar item takes a soft tint of the same colour.
  const tint = (c: string) =>
    `--sidebar-accent:color-mix(in oklab,${c} 16%,transparent);--sidebar-accent-foreground:var(--foreground)`;
  // An optional second colour (DEPLOYMENT_ACCENT_2 / _2_DARK) for gradients
  // and highlights, so a two-colour brand keeps both its colours.
  const two = process.env.DEPLOYMENT_ACCENT_2?.trim();
  const twoDark = process.env.DEPLOYMENT_ACCENT_2_DARK?.trim() || two;
  const brand2 = (c: string | undefined) => (c && HEX.test(c) ? `;--brand-2:${c}` : "");
  return (
    `:root{--primary:${light};--sidebar-primary:${light};--ring:${light};${tint(light)}${brand2(two)}}` +
    `.dark{--primary:${dark};--sidebar-primary:${dark};--ring:${dark};--primary-foreground:#1d2125;${tint(dark)}${brand2(twoDark)}}`
  );
}
