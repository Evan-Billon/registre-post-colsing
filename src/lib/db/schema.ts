import {
  pgTable,
  uuid,
  text,
  timestamp,
  date,
  integer,
  numeric,
  jsonb,
  bigserial,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const cabinets = pgTable("cabinets", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  cabinetId: uuid("cabinet_id").references(() => cabinets.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dossiers = pgTable("dossiers", {
  id: uuid("id").primaryKey().defaultRandom(),
  cabinetId: uuid("cabinet_id").references(() => cabinets.id),
  name: text("name").notNull(),
  targetCompany: text("target_company").notNull(),
  acquirer: text("acquirer").notNull(),
  seller: text("seller").notNull(),
  closingDate: date("closing_date", { mode: "string" }).notNull(),
  priceEur: numeric("price_eur", { mode: "number" }),
  notes: text("notes"),
  status: text("status").notNull().default("actif"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dossierMembers = pgTable(
  "dossier_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dossierId: uuid("dossier_id").notNull().references(() => dossiers.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("dossier_members_unique").on(t.dossierId, t.userId)],
);

export const invitations = pgTable("invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  dossierId: uuid("dossier_id").notNull().references(() => dossiers.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").notNull(),
  token: text("token").notNull().unique(),
  invitedBy: uuid("invited_by").references(() => users.id),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  dossierId: uuid("dossier_id").notNull().references(() => dossiers.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  storageKey: text("storage_key").notNull(),
  uploadedBy: uuid("uploaded_by").references(() => users.id),
  extractionStatus: text("extraction_status").notNull().default("aucune"),
  extractionError: text("extraction_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const obligations = pgTable(
  "obligations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dossierId: uuid("dossier_id").notNull().references(() => dossiers.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "set null" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    responsible: text("responsible"),
    beneficiary: text("beneficiary"),
    amountEur: numeric("amount_eur", { mode: "number" }),
    dueDate: date("due_date", { mode: "string" }),
    dateRule: text("date_rule"),
    status: text("status").notNull().default("a_venir"),
    validationStatus: text("validation_status").notNull().default("proposee"),
    sourceExcerpt: text("source_excerpt"),
    sourceRef: text("source_ref"),
    confidence: text("confidence"),
    pointsToCheck: text("points_to_check"),
    alertRoles: jsonb("alert_roles").$type<string[]>().notNull().default([]),
    version: integer("version").notNull().default(0),
    validatedBy: uuid("validated_by").references(() => users.id),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("obligations_dossier_idx").on(t.dossierId)],
);

export const obligationVersions = pgTable("obligation_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  obligationId: uuid("obligation_id").notNull().references(() => obligations.id, { onDelete: "cascade" }),
  version: integer("version").notNull(),
  snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
  changedBy: uuid("changed_by").references(() => users.id),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const journal = pgTable(
  "journal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    dossierId: uuid("dossier_id").notNull().references(() => dossiers.id, { onDelete: "cascade" }),
    obligationId: uuid("obligation_id"),
    documentId: uuid("document_id"),
    actorId: uuid("actor_id"),
    actorLabel: text("actor_label").notNull(),
    type: text("type").notNull(),
    message: text("message").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>(),
    prevHash: text("prev_hash"),
    hash: text("hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("journal_dossier_idx").on(t.dossierId, t.seq)],
);

export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    obligationId: uuid("obligation_id").notNull().references(() => obligations.id, { onDelete: "cascade" }),
    dossierId: uuid("dossier_id").notNull().references(() => dossiers.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    threshold: integer("threshold").notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("alerts_unique").on(t.obligationId, t.userId, t.threshold, t.dueDate)],
);

export const emails = pgTable("emails", {
  id: uuid("id").primaryKey().defaultRandom(),
  dossierId: uuid("dossier_id"),
  toEmail: text("to_email").notNull(),
  subject: text("subject").notNull(),
  bodyText: text("body_text").notNull(),
  status: text("status").notNull(),
  providerId: text("provider_id"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Dossier = typeof dossiers.$inferSelect;
export type Obligation = typeof obligations.$inferSelect;
export type DocumentRow = typeof documents.$inferSelect;
export type JournalRow = typeof journal.$inferSelect;
