/** Languages the interface speaks. Client-safe: no server imports here. */
export const LOCALES = ["en", "fa"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "locale";

export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  fa: "فارسی",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function dirOf(locale: Locale): "ltr" | "rtl" {
  return locale === "fa" ? "rtl" : "ltr";
}

/** The Intl tag to format with: Persian gets the Solar Hijri calendar it reads in. */
export function intlTag(locale: Locale) {
  return locale === "fa" ? "fa-IR" : "en-GB";
}

/**
 * The clock times are shown on. The server runs on UTC, so without this a
 * Persian reader sees "10:30" for something done at 14:00 Tehran time. Fixed
 * per language (rather than the browser's) so the server render and the
 * browser agree. English keeps the runtime's zone, as before.
 */
export function timeZoneOf(locale: Locale): string | undefined {
  return locale === "fa" ? "Asia/Tehran" : undefined;
}
