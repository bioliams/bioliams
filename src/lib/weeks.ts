/**
 * Weekly series for charts. Queries only return weeks that had activity, so a
 * lab with one busy week drew one bar across the whole chart; this lays the
 * rows onto a fixed run of weeks, empty weeks included.
 */

/** Monday of the week containing `d`, as "YYYY-MM-DD" (Postgres' date_trunc('week')). */
export function weekStart(d: Date): string {
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const offset = (day.getUTCDay() + 6) % 7; // Monday → 0 … Sunday → 6
  day.setUTCDate(day.getUTCDate() - offset);
  return day.toISOString().slice(0, 10);
}

/** The last `count` weeks up to `now`, oldest first, each filled from `rows` or `empty`. */
export function fillWeeks<R extends { week: string }>(
  rows: R[],
  count: number,
  empty: (week: string) => R,
  now: Date = new Date()
): R[] {
  const byWeek = new Map(rows.map((r) => [r.week, r]));
  const last = new Date(`${weekStart(now)}T00:00:00Z`);
  const out: R[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(last);
    d.setUTCDate(d.getUTCDate() - i * 7);
    const week = d.toISOString().slice(0, 10);
    out.push(byWeek.get(week) ?? empty(week));
  }
  return out;
}
