/**
 * Positions inside a gridded box or rack. Rows are letters (A, B, …) and
 * columns are 1-based numbers, the way they're printed on the box; the database
 * keeps both 0-based.
 */

export const MAX_GRID_ROWS = 26; // one letter per row
export const MAX_GRID_COLS = 48;

export function wellLabel(row: number, col: number) {
  return `${String.fromCharCode(65 + row)}${col + 1}`;
}

/**
 * What's wrong with a requested position, or null if it can be used.
 * `occupiedBy` is whatever already sits in that well (the record being edited
 * is excluded by the caller, so it can stay where it is).
 */
export function positionProblem(
  grid: { rows: number | null; cols: number | null },
  row: number,
  col: number,
  occupiedBy?: string | null
): string | null {
  if (!grid.rows || !grid.cols) return "This location has no grid of positions";
  if (!Number.isInteger(row) || !Number.isInteger(col)) return "Position must be a whole number";
  if (row < 0 || col < 0 || row >= grid.rows || col >= grid.cols) {
    return `Position is outside the ${grid.rows}×${grid.cols} grid`;
  }
  if (occupiedBy) return `${wellLabel(row, col)} is already taken by ${occupiedBy}`;
  return null;
}

/**
 * The next empty well after `after`, reading the box row by row (A1, A2, … B1),
 * wrapping to the start if the end is full. Null when the box has no room.
 * Used to move on to the next tube when registering a run of samples.
 */
export function nextFreeWell(
  rows: number,
  cols: number,
  taken: Iterable<{ row: number; col: number }>,
  after: { row: number; col: number } | null
): { row: number; col: number } | null {
  const used = new Set<number>();
  for (const w of taken) used.add(w.row * cols + w.col);
  const total = rows * cols;
  const start = after ? after.row * cols + after.col + 1 : 0;
  for (let i = 0; i < total; i++) {
    const n = (start + i) % total;
    if (!used.has(n)) return { row: Math.floor(n / cols), col: n % cols };
  }
  return null;
}
