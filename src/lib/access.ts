import "server-only";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb, schema } from "./db";
import { getCurrentUser, requireUser } from "./auth";
import type { User } from "./db/schema";
import { EDITOR_ROLES, type Role } from "./labels";

async function lookup(user: User, dossierId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(dossierId)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ dossier: schema.dossiers, role: schema.dossierMembers.role })
    .from(schema.dossierMembers)
    .innerJoin(schema.dossiers, eq(schema.dossiers.id, schema.dossierMembers.dossierId))
    .where(and(eq(schema.dossierMembers.dossierId, dossierId), eq(schema.dossierMembers.userId, user.id)));
  if (!row) return null;
  const role = row.role as Role;
  return { user, dossier: row.dossier, role, canEdit: EDITOR_ROLES.includes(role), db };
}

/**
 * Cloisonnement strict : un utilisateur n'accède à un dossier que s'il en est membre.
 * Renvoie 404 (et non 403) pour ne pas révéler l'existence du dossier.
 */
export async function requireDossierAccess(dossierId: string, opts: { edit?: boolean } = {}) {
  const user = await requireUser();
  const ctx = await lookup(user, dossierId);
  if (!ctx) notFound();
  if (opts.edit && !ctx.canEdit) throw new Error("Action réservée au cabinet et à l'avocat du dossier.");
  return ctx;
}

/** Variante pour les routes API : renvoie null au lieu de rediriger. */
export async function getDossierAccess(dossierId: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  return lookup(user, dossierId);
}
