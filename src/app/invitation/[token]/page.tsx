import { and, eq, isNull } from "drizzle-orm";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { acceptInvitation } from "@/app/actions/auth";
import { getDb, schema } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { ROLE_LABELS, label } from "@/lib/labels";

export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const [row] = await db
    .select({ inv: schema.invitations, dossier: schema.dossiers })
    .from(schema.invitations)
    .innerJoin(schema.dossiers, eq(schema.dossiers.id, schema.invitations.dossierId))
    .where(and(eq(schema.invitations.token, token), isNull(schema.invitations.acceptedAt)));

  if (!row) {
    return (
      <AuthShell title="Invitation invalide">
        <p className="text-sm text-muted">Ce lien d&apos;invitation est invalide ou a déjà été utilisé.</p>
      </AuthShell>
    );
  }
  const user = await getCurrentUser();
  const [existing] = user ? [] : await db.select().from(schema.users).where(eq(schema.users.email, row.inv.email));

  return (
    <AuthShell
      title={`Dossier « ${row.dossier.name} »`}
      subtitle={`Vous êtes invité(e) en tant que ${label(ROLE_LABELS, row.inv.role)} (${row.inv.email}).`}
    >
      <ActionForm action={acceptInvitation} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        {user ? (
          <p className="text-sm">Connecté(e) en tant que {user.email}.</p>
        ) : existing ? (
          <div>
            <label className="lbl">Mot de passe de votre compte</label>
            <input name="password" type="password" className="input" required />
          </div>
        ) : (
          <>
            <div>
              <label className="lbl">Votre nom</label>
              <input name="name" className="input" required />
            </div>
            <div>
              <label className="lbl">Choisissez un mot de passe (10 caractères minimum)</label>
              <input name="password" type="password" className="input" required minLength={10} />
            </div>
          </>
        )}
        <SubmitButton className="btn-primary w-full">Rejoindre le dossier</SubmitButton>
      </ActionForm>
    </AuthShell>
  );
}
