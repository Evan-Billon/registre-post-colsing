"use server";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { requireDossierAccess } from "@/lib/access";
import { appendJournal } from "@/lib/journal";
import { sendEmail } from "@/lib/email";
import { appUrl } from "@/lib/env";
import { randomToken } from "@/lib/crypto";
import { isISODate } from "@/lib/dates";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/labels";
import { createDemoDossier } from "@/lib/demo";
import { runAlerts } from "@/lib/alerts";
import { errorState, optNum, optStr, str, type FormState } from "@/lib/form";

export async function createDossier(_: FormState, fd: FormData): Promise<FormState> {
  let id: string;
  try {
    const user = await requireUser();
    const name = str(fd, "name");
    const targetCompany = str(fd, "targetCompany");
    const acquirer = str(fd, "acquirer");
    const seller = str(fd, "seller");
    const closingDate = str(fd, "closingDate");
    if (!name || !targetCompany || !acquirer || !seller) throw new Error("Nom, société cédée, acquéreur et cédant sont obligatoires.");
    if (!isISODate(closingDate)) throw new Error("Date de closing invalide.");
    const db = await getDb();
    const dossier = await db.transaction(async (tx) => {
      const [d] = await tx
        .insert(schema.dossiers)
        .values({
          cabinetId: user.cabinetId,
          name,
          targetCompany,
          acquirer,
          seller,
          closingDate,
          priceEur: optNum(fd, "priceEur"),
          notes: optStr(fd, "notes"),
          createdBy: user.id,
        })
        .returning();
      await tx.insert(schema.dossierMembers).values({ dossierId: d.id, userId: user.id, role: "cabinet" });
      return d;
    });
    await appendJournal(db, {
      dossierId: dossier.id,
      actor: user,
      type: "dossier_cree",
      message: `Dossier « ${name} » créé (closing le ${closingDate}).`,
      data: { name, targetCompany, acquirer, seller, closingDate },
    });
    id = dossier.id;
  } catch (e) {
    return errorState(e);
  }
  redirect(`/dossiers/${id}/documents`);
}

export async function createDemo() {
  const user = await requireUser();
  const db = await getDb();
  const id = await createDemoDossier(db, user);
  redirect(`/dossiers/${id}`);
}

export async function inviteMember(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const dossierId = str(fd, "dossierId");
    const { user, dossier, db } = await requireDossierAccess(dossierId, { edit: true });
    const email = str(fd, "email").toLowerCase();
    const role = str(fd, "role") as Role;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("E-mail invalide.");
    if (!ROLES.includes(role)) throw new Error("Rôle invalide.");

    const [existingUser] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    if (existingUser) {
      const [m] = await db
        .select()
        .from(schema.dossierMembers)
        .where(and(eq(schema.dossierMembers.dossierId, dossierId), eq(schema.dossierMembers.userId, existingUser.id)));
      if (m) throw new Error("Cette personne est déjà membre du dossier.");
    }
    const token = randomToken();
    await db.insert(schema.invitations).values({ dossierId, email, role, token, invitedBy: user.id });
    const link = `${appUrl()}/invitation/${token}`;
    await sendEmail(db, {
      dossierId,
      to: email,
      subject: `Invitation au registre post-closing : ${dossier.name}`,
      text: `Bonjour,\n\n${user.name} vous invite à suivre les échéances post-closing du dossier « ${dossier.name} » en tant que ${ROLE_LABELS[role]}.\n\nAccepter l'invitation : ${link}\n`,
    });
    await appendJournal(db, {
      dossierId,
      actor: user,
      type: "invitation_envoyee",
      message: `Invitation envoyée à ${email} (${ROLE_LABELS[role]}).`,
      data: { email, role },
    });
    revalidatePath(`/dossiers/${dossierId}/membres`);
    return { ok: `Invitation créée. Lien : ${link}` };
  } catch (e) {
    return errorState(e);
  }
}

export async function removeMember(fd: FormData) {
  const dossierId = str(fd, "dossierId");
  const memberId = str(fd, "memberId");
  const { user, db } = await requireDossierAccess(dossierId, { edit: true });
  const [m] = await db
    .select({ m: schema.dossierMembers, u: schema.users })
    .from(schema.dossierMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.dossierMembers.userId))
    .where(and(eq(schema.dossierMembers.id, memberId), eq(schema.dossierMembers.dossierId, dossierId)));
  if (!m) return;
  if (m.u.id === user.id) throw new Error("Vous ne pouvez pas vous retirer vous-même.");
  await db.delete(schema.dossierMembers).where(eq(schema.dossierMembers.id, memberId));
  await appendJournal(db, {
    dossierId,
    actor: user,
    type: "membre_retire",
    message: `${m.u.name} (${m.u.email}) a été retiré du dossier.`,
  });
  revalidatePath(`/dossiers/${dossierId}/membres`);
}

export async function closeDossier(fd: FormData) {
  const dossierId = str(fd, "dossierId");
  const { user, dossier, db } = await requireDossierAccess(dossierId, { edit: true });
  const next = dossier.status === "actif" ? "clos" : "actif";
  await db.update(schema.dossiers).set({ status: next }).where(eq(schema.dossiers.id, dossierId));
  await appendJournal(db, {
    dossierId,
    actor: user,
    type: "dossier_statut",
    message: next === "clos" ? "Dossier clos : plus aucune alerte ne sera envoyée." : "Dossier réactivé.",
  });
  revalidatePath(`/dossiers/${dossierId}`);
}

export async function runAlertsNow(_state: FormState, _fd: FormData): Promise<FormState> {
  try {
    await requireUser();
    const db = await getDb();
    const r = await runAlerts(db);
    revalidatePath("/", "layout");
    return { ok: `${r.examined} obligation(s) examinée(s), ${r.sent} alerte(s) et ${r.reminders} relance(s) envoyée(s).` };
  } catch (e) {
    return errorState(e);
  }
}

export async function updateDossier(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const dossierId = str(fd, "dossierId");
    const { user, dossier, db } = await requireDossierAccess(dossierId, { edit: true });
    const next = {
      name: str(fd, "name"),
      targetCompany: str(fd, "targetCompany"),
      acquirer: str(fd, "acquirer"),
      seller: str(fd, "seller"),
      closingDate: str(fd, "closingDate"),
      priceEur: optNum(fd, "priceEur"),
      notes: optStr(fd, "notes"),
    };
    if (!next.name || !next.targetCompany || !next.acquirer || !next.seller) throw new Error("Nom, société cédée, acquéreur et cédant sont obligatoires.");
    if (!isISODate(next.closingDate)) throw new Error("Date de closing invalide.");
    const labels: Record<string, string> = {
      name: "nom", targetCompany: "société cédée", acquirer: "acquéreur", seller: "cédant",
      closingDate: "date de closing", priceEur: "prix", notes: "notes",
    };
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => (dossier[k] ?? null) !== (next[k] ?? null));
    if (!changed.length) return { ok: "Aucune modification." };
    await db.update(schema.dossiers).set(next).where(eq(schema.dossiers.id, dossierId));
    await appendJournal(db, {
      dossierId,
      actor: user,
      type: "dossier_modifie",
      message: `Informations du dossier modifiées : ${changed
        .filter((k) => k !== "notes")
        .map((k) => `${labels[k]} « ${dossier[k] ?? "—"} » → « ${next[k] ?? "—"} »`)
        .join(" ; ") || "notes"}.`,
      data: { before: Object.fromEntries(changed.map((k) => [k, dossier[k]])), after: Object.fromEntries(changed.map((k) => [k, next[k]])) },
    });
    revalidatePath(`/dossiers/${dossierId}`, "layout");
    return { ok: "Dossier mis à jour." };
  } catch (e) {
    return errorState(e);
  }
}
