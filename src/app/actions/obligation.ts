"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { schema } from "@/lib/db";
import type { Obligation } from "@/lib/db/schema";
import { requireDossierAccess } from "@/lib/access";
import { appendJournal } from "@/lib/journal";
import { storeDocument } from "@/lib/documents";
import { formatDate, isISODate } from "@/lib/dates";
import {
  ACTION_KINDS,
  ACTION_LABELS,
  ACTION_STATUS,
  OBLIGATION_TYPES,
  ROLES,
  STATUSES,
  STATUS_LABELS,
  TYPE_LABELS,
  type ActionKind,
  type ObligationStatus,
} from "@/lib/labels";
import { errorState, optNum, optStr, str, type FormState } from "@/lib/form";

const TRACKED_FIELDS = [
  "type",
  "title",
  "description",
  "responsible",
  "beneficiary",
  "amountEur",
  "dueDate",
  "dateRule",
  "alertRoles",
] as const;

const FIELD_LABELS: Record<(typeof TRACKED_FIELDS)[number], string> = {
  type: "type",
  title: "intitulé",
  description: "description",
  responsible: "responsable",
  beneficiary: "bénéficiaire",
  amountEur: "montant",
  dueDate: "échéance",
  dateRule: "règle de date",
  alertRoles: "destinataires des alertes",
};

function readFields(fd: FormData) {
  const type = str(fd, "type");
  if (!(OBLIGATION_TYPES as readonly string[]).includes(type)) throw new Error("Type d'obligation invalide.");
  const title = str(fd, "title");
  if (!title) throw new Error("L'intitulé est obligatoire.");
  const dueDate = optStr(fd, "dueDate");
  if (dueDate && !isISODate(dueDate)) throw new Error("Date d'échéance invalide.");
  const alertRoles = fd.getAll("alertRoles").map(String).filter((r) => (ROLES as readonly string[]).includes(r));
  return {
    type,
    title,
    description: optStr(fd, "description"),
    responsible: optStr(fd, "responsible"),
    beneficiary: optStr(fd, "beneficiary"),
    amountEur: optNum(fd, "amountEur"),
    dueDate,
    dateRule: optStr(fd, "dateRule"),
    alertRoles,
  };
}

function snapshot(o: Obligation) {
  return Object.fromEntries([...TRACKED_FIELDS, "status"].map((k) => [k, o[k as keyof Obligation] ?? null]));
}

async function loadObligation(fd: FormData, edit: boolean) {
  const dossierId = str(fd, "dossierId");
  const obligationId = str(fd, "obligationId");
  const ctx = await requireDossierAccess(dossierId, { edit });
  const [o] = await ctx.db
    .select()
    .from(schema.obligations)
    .where(and(eq(schema.obligations.id, obligationId), eq(schema.obligations.dossierId, dossierId)));
  if (!o) throw new Error("Obligation introuvable.");
  return { ...ctx, o };
}

/** Validation humaine d'une clause proposée : active les alertes. */
export async function validateObligation(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { user, db, o } = await loadObligation(fd, true);
    if (o.validationStatus !== "proposee") throw new Error("Cette clause a déjà été traitée.");
    const fields = readFields(fd);
    if (!fields.dueDate) throw new Error("Une échéance est obligatoire pour valider : les alertes en dépendent.");
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.obligations)
        .set({
          ...fields,
          validationStatus: "validee",
          version: 1,
          validatedBy: user.id,
          validatedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.obligations.id, o.id))
        .returning();
      await tx.insert(schema.obligationVersions).values({
        obligationId: o.id,
        version: 1,
        snapshot: snapshot(updated),
        changedBy: user.id,
        reason: "Validation initiale",
      });
    });
    const corrected = TRACKED_FIELDS.filter(
      (k) => k !== "alertRoles" && JSON.stringify(o[k] ?? null) !== JSON.stringify(fields[k] ?? null),
    );
    await appendJournal(db, {
      dossierId: o.dossierId,
      obligationId: o.id,
      actor: user,
      type: "clause_validee",
      message: `Clause validée : « ${fields.title} », échéance le ${formatDate(fields.dueDate)}.${
        corrected.length ? ` Champs corrigés par rapport à la proposition : ${corrected.map((k) => FIELD_LABELS[k]).join(", ")}.` : ""
      }`,
      data: { proposed: snapshot(o), validated: fields },
    });
    revalidatePath(`/dossiers/${o.dossierId}`);
    return { ok: "Clause validée, alertes activées." };
  } catch (e) {
    return errorState(e);
  }
}

export async function rejectObligation(fd: FormData) {
  const { user, db, o } = await loadObligation(fd, true);
  if (o.validationStatus !== "proposee") return;
  await db
    .update(schema.obligations)
    .set({ validationStatus: "rejetee", updatedAt: new Date() })
    .where(eq(schema.obligations.id, o.id));
  await appendJournal(db, {
    dossierId: o.dossierId,
    obligationId: o.id,
    actor: user,
    type: "clause_rejetee",
    message: `Proposition écartée : « ${o.title} ».`,
  });
  revalidatePath(`/dossiers/${o.dossierId}`);
}

/** Saisie manuelle guidée (sans dépôt de document) : validée directement par son auteur. */
export async function createManualObligation(_: FormState, fd: FormData): Promise<FormState> {
  let dossierId: string;
  try {
    dossierId = str(fd, "dossierId");
    const { user, db } = await requireDossierAccess(dossierId, { edit: true });
    const fields = readFields(fd);
    if (!fields.dueDate) throw new Error("Une échéance est obligatoire.");
    const o = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(schema.obligations)
        .values({
          ...fields,
          dossierId,
          sourceRef: optStr(fd, "sourceRef"),
          sourceExcerpt: optStr(fd, "sourceExcerpt"),
          validationStatus: "validee",
          version: 1,
          validatedBy: user.id,
          validatedAt: new Date(),
          confidence: "saisie",
        })
        .returning();
      await tx.insert(schema.obligationVersions).values({
        obligationId: created.id,
        version: 1,
        snapshot: snapshot(created),
        changedBy: user.id,
        reason: "Saisie manuelle",
      });
      return created;
    });
    await appendJournal(db, {
      dossierId,
      obligationId: o.id,
      actor: user,
      type: "clause_validee",
      message: `Obligation saisie manuellement et validée : « ${o.title} » (${TYPE_LABELS[o.type as keyof typeof TYPE_LABELS]}), échéance le ${formatDate(o.dueDate)}.`,
      data: { fields },
    });
  } catch (e) {
    return errorState(e);
  }
  redirect(`/dossiers/${dossierId}`);
}

/** Modification d'une clause validée : nouvelle version, jamais d'écrasement silencieux. */
export async function updateObligation(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { user, db, o } = await loadObligation(fd, true);
    if (o.validationStatus !== "validee") throw new Error("Seule une clause validée peut être modifiée ici.");
    const reason = str(fd, "reason");
    if (!reason) throw new Error("Indiquez le motif de la modification (avenant, correction…).");
    const fields = readFields(fd);
    if (!fields.dueDate) throw new Error("Une échéance est obligatoire.");
    const changed = TRACKED_FIELDS.filter((k) => JSON.stringify(o[k] ?? null) !== JSON.stringify(fields[k] ?? null));
    if (!changed.length) return { ok: "Aucune modification." };
    const version = o.version + 1;
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.obligations)
        .set({ ...fields, version, updatedAt: new Date() })
        .where(eq(schema.obligations.id, o.id))
        .returning();
      await tx.insert(schema.obligationVersions).values({
        obligationId: o.id,
        version,
        snapshot: snapshot(updated),
        changedBy: user.id,
        reason,
      });
    });
    const details = changed.map((k) => {
      const before = o[k];
      const after = fields[k];
      const fmt = (v: unknown) => (k === "dueDate" ? formatDate(v as string) : Array.isArray(v) ? v.join(", ") || "tous" : String(v ?? "—"));
      return `${FIELD_LABELS[k]} : ${fmt(before)} → ${fmt(after)}`;
    });
    await appendJournal(db, {
      dossierId: o.dossierId,
      obligationId: o.id,
      actor: user,
      type: "clause_modifiee",
      message: `Version ${version} de « ${fields.title} ». Motif : ${reason}. ${details.join(" ; ")}.`,
      data: { version, reason, before: snapshot(o), after: fields },
    });
    revalidatePath(`/dossiers/${o.dossierId}/obligations/${o.id}`);
    return { ok: `Version ${version} enregistrée.` };
  } catch (e) {
    return errorState(e);
  }
}

/** Enregistre une action réalisée (notification, paiement, libération…) avec sa pièce. */
export async function recordAction(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { user, db, o } = await loadObligation(fd, false);
    if (o.validationStatus !== "validee") throw new Error("Validez d'abord la clause.");
    const kind = str(fd, "kind") as ActionKind;
    if (!ACTION_KINDS.includes(kind)) throw new Error("Type d'action invalide.");
    const occurredOn = str(fd, "occurredOn");
    if (!isISODate(occurredOn)) throw new Error("Date de l'action invalide.");
    const note = optStr(fd, "note");
    const file = fd.get("proof");
    let proof: { id: string; filename: string; sha256: string } | null = null;
    if (file instanceof File && file.size > 0) {
      const doc = await storeDocument(o.dossierId, file, "preuve", user);
      proof = { id: doc.id, filename: doc.filename, sha256: doc.sha256 };
    }
    const requested = str(fd, "status");
    const newStatus: ObligationStatus | undefined = (STATUSES as readonly string[]).includes(requested)
      ? (requested as ObligationStatus)
      : ACTION_STATUS[kind];
    if (newStatus && newStatus !== o.status) {
      await db.update(schema.obligations).set({ status: newStatus, updatedAt: new Date() }).where(eq(schema.obligations.id, o.id));
    }
    await appendJournal(db, {
      dossierId: o.dossierId,
      obligationId: o.id,
      documentId: proof?.id ?? null,
      actor: user,
      type: "action",
      message: `${ACTION_LABELS[kind]} le ${formatDate(occurredOn)} pour « ${o.title} »${note ? ` : ${note}` : ""}${
        proof ? `. Pièce : ${proof.filename} (SHA-256 ${proof.sha256.slice(0, 16)}…)` : ""
      }${newStatus && newStatus !== o.status ? `. Statut : ${STATUS_LABELS[o.status as ObligationStatus]} → ${STATUS_LABELS[newStatus]}` : ""}.`,
      data: { kind, occurredOn, note, proof, previousStatus: o.status, newStatus: newStatus ?? o.status },
    });
    revalidatePath(`/dossiers/${o.dossierId}/obligations/${o.id}`);
    return { ok: "Action enregistrée au journal." };
  } catch (e) {
    return errorState(e);
  }
}
