import {
  pgTable,
  text,
  timestamp,
  integer,
  jsonb,
  boolean,
  numeric,
  index,
  uniqueIndex,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organization, user } from "./auth";

export type FieldType =
  | "text"
  | "number"
  | "date"
  | "select"
  | "multiselect"
  | "boolean"
  | "entity-link"
  | "user"
  | "file";

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[]; // for select / multiselect
  unit?: string; // for number
  linkedTypeSlug?: string; // for entity-link
}

const id = (name = "id") =>
  text(name)
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const orgId = () =>
  text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" });

export const entityTypes = pgTable(
  "entity_types",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    icon: text("icon"),
    color: text("color"),
    prefix: text("prefix").notNull(), // display-ID prefix, e.g. "SMP"
    counter: integer("counter").notNull().default(0),
    fields: jsonb("fields").$type<FieldDef[]>().notNull().default([]),
    isInventory: boolean("is_inventory").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("entity_types_org_slug_idx").on(t.organizationId, t.slug)]
);

export const locations = pgTable(
  "locations",
  {
    id: id(),
    organizationId: orgId(),
    parentId: text("parent_id"),
    name: text("name").notNull(),
    kind: text("kind", {
      enum: ["site", "room", "freezer", "shelf", "rack", "box"],
    }).notNull(),
    gridRows: integer("grid_rows"),
    gridCols: integer("grid_cols"),
    /** In a backup freezer: the place in the main freezer this one copies.
     *  Set on the backup freezer itself and on each of its racks and boxes. */
    mirrorOfId: text("mirror_of_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("locations_org_idx").on(t.organizationId),
    index("locations_parent_idx").on(t.parentId),
    index("locations_mirror_idx").on(t.mirrorOfId),
  ]
);

export const entities = pgTable(
  "entities",
  {
    id: id(),
    organizationId: orgId(),
    entityTypeId: text("entity_type_id")
      .notNull()
      .references(() => entityTypes.id, { onDelete: "cascade" }),
    displayId: text("display_id").notNull(), // e.g. SMP-000123
    name: text("name").notNull(),
    status: text("status").notNull().default("active"),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    locationId: text("location_id").references(() => locations.id, {
      onDelete: "set null",
    }),
    positionRow: integer("position_row"),
    positionCol: integer("position_col"),
    parentId: text("parent_id"),
    /** Which stream of work this belongs to; null means lab-wide. */
    projectId: text("project_id"),
    /** Who has this off the shelf right now, if anyone. */
    checkedOutBy: text("checked_out_by").references(() => user.id),
    checkedOutAt: timestamp("checked_out_at"),
    /** How much left the shelf with the check-out, in the stock unit; null if none. */
    checkedOutQuantity: numeric("checked_out_quantity"),
    createdBy: text("created_by").references(() => user.id),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("entities_org_display_idx").on(t.organizationId, t.displayId),
    index("entities_org_type_idx").on(t.organizationId, t.entityTypeId),
    index("entities_location_idx").on(t.locationId),
    index("entities_parent_idx").on(t.parentId),
    index("entities_project_idx").on(t.projectId),
  ]
);

export const inventoryItems = pgTable(
  "inventory_items",
  {
    id: id(),
    organizationId: orgId(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" })
      .unique(),
    quantity: numeric("quantity").notNull().default("0"),
    unit: text("unit").notNull().default("units"),
    minThreshold: numeric("min_threshold"),
    /**
     * The level at which the item counts as out of stock. Usually 0, but a
     * bottle with 2 mL of dead volume is empty long before it reads zero.
     */
    zeroPoint: numeric("zero_point").notNull().default("0"),
    lot: text("lot"),
    expiresAt: timestamp("expires_at"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("inventory_org_idx").on(t.organizationId)]
);

/**
 * Every movement of stock, kept as an append-only history.
 *
 * `inventory_items.quantity` is the current level; this is how it got there.
 * A bare quantity can answer "how much is left" but never "who used the last of
 * it, and when" — which is the question a lab actually asks.
 */
export const inventoryEvents = pgTable(
  "inventory_events",
  {
    id: id(),
    organizationId: orgId(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: [
        "consume",
        "receive",
        "adjust",
        "split",
        "discard",
        "return",
        "transfer",
        "checkout",
        "checkin",
      ],
    }).notNull(),
    delta: numeric("delta").notNull(), // signed: negative for consumption
    /** Why, or where it went — a discarded vial without a reason teaches nobody. */
    note: text("note"),
    quantityAfter: numeric("quantity_after").notNull(),
    unit: text("unit").notNull(),
    actorId: text("actor_id").references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("inventory_events_org_created_idx").on(t.organizationId, t.createdAt),
    index("inventory_events_entity_idx").on(t.entityId),
  ]
);

/**
 * A stream of work — a grant, a collaboration, a thesis chapter.
 *
 * Projects exist to *restrict* visibility, so the rule is deliberately blunt:
 * a member with no project assignments sees the whole lab, and a member with
 * one or more sees only those projects. That way adding projects doesn't
 * quietly hide records from everyone who hasn't been assigned yet.
 */
export const projects = pgTable(
  "projects",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    description: text("description"),
    archivedAt: timestamp("archived_at"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("projects_org_idx").on(t.organizationId)]
);

export const projectMembers = pgTable(
  "project_members",
  {
    id: id(),
    organizationId: orgId(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("project_members_unique_idx").on(t.projectId, t.userId),
    index("project_members_user_idx").on(t.userId),
  ]
);

/**
 * A named search: "my cell lines", "everything low in the -80".
 *
 * Saved for the whole lab rather than per person — the useful views in a lab
 * are shared conventions, and a colleague asking "how do you find X?" should be
 * answerable with "it's in the views list".
 */
export const savedViews = pgTable(
  "saved_views",
  {
    id: id(),
    organizationId: orgId(),
    typeSlug: text("type_slug").notNull(),
    name: text("name").notNull(),
    query: jsonb("query").$type<Record<string, string>>().notNull().default({}),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("saved_views_org_type_idx").on(t.organizationId, t.typeSlug)]
);

/**
 * "We're nearly out of Q5" through to it being on the shelf.
 *
 * Kept separate from inventory rather than as a pending quantity: a request is
 * a decision with a person and a date attached, and it stays interesting after
 * the stock arrives — which is exactly what a bare quantity can never tell you.
 */
export const purchaseRequests = pgTable(
  "purchase_requests",
  {
    id: id(),
    organizationId: orgId(),
    itemName: text("item_name").notNull(),
    vendor: text("vendor"),
    catalogNumber: text("catalog_number"),
    quantity: numeric("quantity").notNull().default("1"),
    unit: text("unit").notNull().default("units"),
    estimatedCost: numeric("estimated_cost"),
    currency: text("currency").notNull().default("USD"),
    notes: text("notes"),
    status: text("status", {
      enum: ["requested", "approved", "ordered", "received", "rejected"],
    })
      .notNull()
      .default("requested"),
    /** Set once received, so the arrival can top up the stock it belongs to. */
    entityId: text("entity_id").references(() => entities.id, { onDelete: "set null" }),
    requestedBy: text("requested_by").references(() => user.id),
    decidedBy: text("decided_by").references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("purchase_requests_org_status_idx").on(t.organizationId, t.status)]
);

/**
 * "Could the biobank pull these for me?" — a member asks, whoever runs the
 * biobank works it through to a pickup.
 *
 * Statuses are deliberately the ones people say out loud: requested,
 * approved (by management), processing, ready (for pickup), collected — or
 * rejected by management / declined by the biobank / cancelled by the person
 * who asked. `response` is the biobank's word back:
 * where to collect, or why not.
 */
export const biobankRequests = pgTable(
  "biobank_requests",
  {
    id: id(),
    organizationId: orgId(),
    title: text("title").notNull(),
    details: text("details"),
    neededBy: timestamp("needed_by"),
    status: text("status", {
      enum: [
        "requested",
        "approved",
        "processing",
        "ready",
        "collected",
        "rejected",
        "declined",
        "cancelled",
      ],
    })
      .notNull()
      .default("requested"),
    response: text("response"),
    /** Who the samples are for, as typed — often not the person entering it. */
    requesterName: text("requester_name"),
    requestedBy: text("requested_by").references(() => user.id),
    handledBy: text("handled_by").references(() => user.id),
    /** Management's decision: who approved or rejected it, when, and why. */
    approvedBy: text("approved_by").references(() => user.id),
    approvedAt: timestamp("approved_at"),
    approvalNote: text("approval_note"),
    readyAt: timestamp("ready_at"),
    collectedAt: timestamp("collected_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("biobank_requests_org_status_idx").on(t.organizationId, t.status),
    index("biobank_requests_requester_idx").on(t.requestedBy),
  ]
);

/** Specific records a biobank request names, when the requester knows them. */
export const biobankRequestItems = pgTable(
  "biobank_request_items",
  {
    id: id(),
    requestId: text("request_id")
      .notNull()
      .references(() => biobankRequests.id, { onDelete: "cascade" }),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    /** How much is asked for, in the record's stock unit; null for "the sample". */
    quantity: numeric("quantity"),
    /** What the biobank actually took from stock when it made this ready. Set once. */
    takenQuantity: numeric("taken_quantity"),
    takenAt: timestamp("taken_at"),
  },
  (t) => [uniqueIndex("biobank_request_items_unique_idx").on(t.requestId, t.entityId)]
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    organizationId: orgId(),
    actorId: text("actor_id").references(() => user.id),
    action: text("action").notNull(), // e.g. entity.create, entity.move
    targetKind: text("target_kind").notNull(), // entity | entity_type | location | inventory | api_key
    targetId: text("target_id").notNull(),
    targetLabel: text("target_label"),
    diff: jsonb("diff").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("audit_org_created_idx").on(t.organizationId, t.createdAt),
    index("audit_target_idx").on(t.targetKind, t.targetId),
  ]
);

export const attachments = pgTable(
  "attachments",
  {
    id: id(),
    organizationId: orgId(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storagePath: text("storage_path").notNull(),
    uploadedBy: text("uploaded_by").references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("attachments_entity_idx").on(t.entityId)]
);

/**
 * Which model answers questions about the lab, and with whose key.
 *
 * One row per lab. Unset means the deployment's shared key (if any) is used —
 * a self-hosted install with no shared key simply shows the assistant as
 * needing configuration, never a broken chat.
 */
export const aiSettings = pgTable("ai_settings", {
  id: id(),
  organizationId: orgId(),
  baseUrl: text("base_url").notNull().default("https://generativelanguage.googleapis.com/v1beta/openai"),
  apiKey: text("api_key"),
  model: text("model").notNull().default("gemini-flash-latest"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const apiKeys = pgTable(
  "api_keys",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    keyPrefix: text("key_prefix").notNull(), // first chars shown in UI
    createdBy: text("created_by").references(() => user.id),
    lastUsedAt: timestamp("last_used_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("api_keys_org_idx").on(t.organizationId)]
);

export const STOCK_ALERT_KINDS = ["expired", "expiring", "out_of_stock", "low_stock"] as const;
export type StockAlertKind = (typeof STOCK_ALERT_KINDS)[number];

/**
 * Request notices: a new biobank request for whoever approves or works it, and
 * news on a request for the person who asked. Unlike stock alarms these are
 * addressed to one person, and resolve once acted on.
 */
export const REQUEST_NOTICE_KINDS = ["request_approval", "request_new", "request_update"] as const;
export type RequestNoticeKind = (typeof REQUEST_NOTICE_KINDS)[number];
export type NotificationKind = StockAlertKind | RequestNoticeKind;

/**
 * A stock alarm: an item that has expired, is about to, or has run out.
 *
 * One row per occurrence. It opens when the condition starts and is resolved
 * (not deleted) when it stops, so a reagent that runs out twice raises two
 * alarms and the history of both survives.
 */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    organizationId: orgId(),
    /** The stock item, for stock alarms. */
    entityId: text("entity_id").references(() => entities.id, { onDelete: "cascade" }),
    /** The biobank request, for request notices. */
    requestId: text("request_id").references(() => biobankRequests.id, { onDelete: "cascade" }),
    /** Who it's for; null means everyone who can see the item (stock alarms). */
    recipientId: text("recipient_id").references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: [...STOCK_ALERT_KINDS, ...REQUEST_NOTICE_KINDS] }).notNull(),
    /** What it said when it was raised — kept for the history once it resolves. */
    message: text("message").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at"),
  },
  (t) => [
    index("notifications_org_idx").on(t.organizationId, t.createdAt),
    index("notifications_recipient_idx").on(t.recipientId),
    // At most one open alarm of a kind per item, even if two requests evaluate at once.
    uniqueIndex("notifications_open_idx")
      .on(t.entityId, t.kind)
      .where(sql`${t.resolvedAt} IS NULL`),
  ]
);

/** Who has seen which alarm. */
export const notificationReads = pgTable(
  "notification_reads",
  {
    notificationId: text("notification_id")
      .notNull()
      .references(() => notifications.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    readAt: timestamp("read_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.notificationId, t.userId] })]
);

/**
 * Something a lab measures — glucose in mg/dL, haemoglobin in g/dL — defined
 * once so every result for it carries the same name and unit.
 *
 * Archived rather than deleted: results already recorded against an analyte
 * must keep meaning what they meant.
 */
export const analytes = pgTable(
  "analytes",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    /** Short code people write on worksheets: GLU, HGB. */
    code: text("code"),
    unit: text("unit"),
    /** Panel it belongs to, for grouping: Biochemistry, Hematology… */
    category: text("category"),
    /** Normal range, when there is one; results outside it are flagged. */
    refLow: numeric("ref_low"),
    refHigh: numeric("ref_high"),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("analytes_org_idx").on(t.organizationId),
    uniqueIndex("analytes_org_name_idx").on(t.organizationId, t.name),
  ]
);

/**
 * One measured value of one analyte on one record (usually a sample).
 *
 * The unit is copied at entry, so changing an analyte's unit later doesn't
 * silently re-label numbers measured in the old one. Values stay text: lab
 * results include "<0.5", "positive" and "haemolysed" as often as numbers.
 */
export const testResults = pgTable(
  "test_results",
  {
    id: id(),
    organizationId: orgId(),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
    analyteId: text("analyte_id")
      .notNull()
      .references(() => analytes.id, { onDelete: "cascade" }),
    value: text("value").notNull(),
    unit: text("unit"),
    measuredAt: timestamp("measured_at"),
    note: text("note"),
    enteredBy: text("entered_by").references(() => user.id),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("test_results_entity_idx").on(t.entityId),
    // One current value per analyte per sample; re-measuring replaces it, and
    // the audit log keeps what it was.
    uniqueIndex("test_results_entity_analyte_idx").on(t.entityId, t.analyteId),
  ]
);

/**
 * A role a lab defines for itself: a name and the permissions it grants.
 * Members hold it as `role:<id>` in their membership, beside the built-in
 * roles (owner, admin, member, storage, viewer), which stay fixed.
 */
export const customRoles = pgTable(
  "custom_roles",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    description: text("description"),
    capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("custom_roles_org_name_idx").on(t.organizationId, t.name)]
);
