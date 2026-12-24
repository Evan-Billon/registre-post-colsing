"use server";
import bcrypt from "bcryptjs";
import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb, schema } from "@/lib/db";
import { createSession, destroySession, getCurrentUser } from "@/lib/auth";
import { signupAllowed } from "@/lib/env";
import { appendJournal } from "@/lib/journal";
import { ROLE_LABELS, type Role } from "@/lib/labels";
import { errorState, str, type FormState } from "@/lib/form";

let dummyHash: string | undefined;

function checkPassword(pw: string) {
  if (pw.length < 10) throw new Error("Le mot de passe doit faire au moins 10 caractères.");
}

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  try {
    if (!signupAllowed()) throw new Error("La création de compte est désactivée.");
    const name = str(fd, "name");
    const email = str(fd, "email").toLowerCase();
    const cabinet = str(fd, "cabinet");
    const password = str(fd, "password");
    if (!name || !email || !cabinet) throw new Error("Tous les champs sont obligatoires.");
    checkPassword(password);
    const db = await getDb();
    const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    if (existing) throw new Error("Un compte existe déjà avec cet e-mail.");
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await db.transaction(async (tx) => {
      const [c] = await tx.insert(schema.cabinets).values({ name: cabinet }).returning();
      const [u] = await tx.insert(schema.users).values({ name, email, passwordHash, cabinetId: c.id }).returning();
      return u;
    });
    await createSession(user.id);
  } catch (e) {
    return errorState(e);
  }
  redirect("/portefeuille");
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const email = str(fd, "email").toLowerCase();
    const password = str(fd, "password");
    const db = await getDb();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    // Comparaison factice si le compte n'existe pas, pour ne pas révéler son existence par le temps de réponse.
    dummyHash ??= await bcrypt.hash("compte-inexistant", 12);
    const ok = await bcrypt.compare(password, user?.passwordHash ?? dummyHash);
    if (!user || !ok) throw new Error("E-mail ou mot de passe incorrect.");
    await createSession(user.id);
  } catch (e) {
    return errorState(e);
  }
  const next = str(fd, "next");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/portefeuille");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

/** Accepte une invitation : crée le compte si besoin, puis rattache l'utilisateur au dossier. */
export async function acceptInvitation(_: FormState, fd: FormData): Promise<FormState> {
  let dossierId: string;
  try {
    const token = str(fd, "token");
    const db = await getDb();
    const [inv] = await db
      .select()
      .from(schema.invitations)
      .where(and(eq(schema.invitations.token, token), isNull(schema.invitations.acceptedAt)));
    if (!inv) throw new Error("Invitation invalide ou déjà utilisée.");

    let user = await getCurrentUser();
    if (!user) {
      const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, inv.email));
      const password = str(fd, "password");
      if (existing) {
        if (!(await bcrypt.compare(password, existing.passwordHash))) throw new Error("Mot de passe incorrect pour ce compte.");
        user = existing;
      } else {
        const name = str(fd, "name");
        if (!name) throw new Error("Indiquez votre nom.");
        checkPassword(password);
        [user] = await db
          .insert(schema.users)
          .values({ name, email: inv.email, passwordHash: await bcrypt.hash(password, 12) })
          .returning();
      }
      await createSession(user.id);
    } else if (user.email !== inv.email) {
      throw new Error(`Cette invitation est destinée à ${inv.email}. Déconnectez-vous d'abord.`);
    }

    await db.transaction(async (tx) => {
      await tx
        .insert(schema.dossierMembers)
        .values({ dossierId: inv.dossierId, userId: user!.id, role: inv.role })
        .onConflictDoNothing();
      await tx.update(schema.invitations).set({ acceptedAt: new Date() }).where(eq(schema.invitations.id, inv.id));
    });
    await appendJournal(db, {
      dossierId: inv.dossierId,
      actor: user,
      type: "membre_ajoute",
      message: `${user.name} (${user.email}) a rejoint le dossier en tant que ${ROLE_LABELS[inv.role as Role] ?? inv.role}.`,
    });
    dossierId = inv.dossierId;
  } catch (e) {
    return errorState(e);
  }
  redirect(`/dossiers/${dossierId}`);
}
