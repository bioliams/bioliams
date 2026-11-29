import type { T } from "./translate";
import type { Messages } from "./messages/en";

// Membership is checked with t.has(), so client bundles carry only the
// reader's own dictionary, not the English one as well.

/** A record status in the reader's language; statuses we don't know pass through. */
export function statusLabel(t: T, status: string) {
  return t.has(`record.statuses.${status}`)
    ? t(`record.statuses.${status as keyof Messages["record"]["statuses"]}`)
    : status;
}

/** A storage kind (freezer, box…) in the reader's language. */
export function kindLabel(t: T, kind: string) {
  return t.has(`record.kinds.${kind}`) ? t(`record.kinds.${kind as keyof Messages["record"]["kinds"]}`) : kind;
}

/** A better-auth error in the reader's language, falling back to its own message. */
export function authError(
  t: T,
  error: { code?: string; message?: string } | null | undefined,
  fallback: string
) {
  const code = error?.code;
  if (code && t.has(`auth.codes.${code}`)) return t(`auth.codes.${code as keyof Messages["auth"]["codes"]}`);
  return t.locale === "en" ? (error?.message ?? fallback) : fallback;
}
