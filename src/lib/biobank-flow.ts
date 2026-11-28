/**
 * Who may move a biobank request where.
 *
 * Three parties: management (biobank:approve) approves or rejects a new
 * request; the biobank (biobank:manage) works an approved one through to
 * pickup; and the requester can withdraw a request or confirm they've picked
 * it up. Kept free of the database so the rules can be tested and shown in
 * the UI from the same source.
 */

export const BIOBANK_STATUSES = [
  "requested",
  "approved",
  "processing",
  "ready",
  "collected",
  "rejected",
  "declined",
  "cancelled",
] as const;
export type BiobankStatus = (typeof BIOBANK_STATUSES)[number];

export const STATUS_LABELS: Record<BiobankStatus, string> = {
  requested: "Awaiting approval",
  approved: "Approved",
  processing: "Processing",
  ready: "Ready for pickup",
  collected: "Collected",
  rejected: "Rejected",
  declined: "Declined",
  cancelled: "Cancelled",
};

export const OPEN_STATUSES: BiobankStatus[] = ["requested", "approved", "processing", "ready"];

export type Hat = "approver" | "biobank" | "requester";

const APPROVER_NEXT: Record<BiobankStatus, BiobankStatus[]> = {
  requested: ["approved", "rejected"],
  approved: [],
  processing: [],
  ready: [],
  collected: [],
  rejected: ["requested"], // reconsider
  declined: [],
  cancelled: [],
};

const BIOBANK_NEXT: Record<BiobankStatus, BiobankStatus[]> = {
  // Nothing is pulled until management has said yes.
  requested: [],
  approved: ["processing", "ready", "declined"],
  processing: ["ready", "declined"],
  ready: ["collected", "processing"], // back to processing if something turned up wrong
  collected: [],
  rejected: [],
  declined: ["approved"], // reopen; it was approved once already
  cancelled: [],
};

const REQUESTER_NEXT: Record<BiobankStatus, BiobankStatus[]> = {
  requested: ["cancelled"],
  approved: ["cancelled"],
  processing: ["cancelled"],
  ready: ["collected"],
  collected: [],
  rejected: [],
  declined: [],
  cancelled: [],
};

const NEXT: Record<Hat, Record<BiobankStatus, BiobankStatus[]>> = {
  approver: APPROVER_NEXT,
  biobank: BIOBANK_NEXT,
  requester: REQUESTER_NEXT,
};

export function allowedNext(from: BiobankStatus, as: Hat[]): BiobankStatus[] {
  const out = new Set<BiobankStatus>();
  for (const hat of as) NEXT[hat][from].forEach((s) => out.add(s));
  return BIOBANK_STATUSES.filter((s) => out.has(s));
}

/** Which hat a move is made in — decides whose note it is. */
export function moveMadeAs(from: BiobankStatus, to: BiobankStatus, as: Hat[]): Hat | null {
  for (const hat of ["approver", "biobank", "requester"] as const) {
    if (as.includes(hat) && NEXT[hat][from].includes(to)) return hat;
  }
  return null;
}

/** A decline or rejection with no reason teaches nobody what to ask for instead. */
export function needsResponse(to: BiobankStatus) {
  return to === "declined" || to === "rejected";
}

/** Moves that hand samples over, and so take them off stock. */
export function takesStock(to: BiobankStatus) {
  return to === "ready" || to === "collected";
}
