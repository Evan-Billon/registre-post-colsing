import { and, desc, eq, isNull } from "drizzle-orm";
import { requireDossierAccess } from "@/lib/access";
import { schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { formatDateTime } from "@/lib/dates";
import { ROLES, ROLE_LABELS, label } from "@/lib/labels";
import { ActionForm, SubmitButton } from "@/components/forms";
import { inviteMember, removeMember } from "@/app/actions/dossier";

export const dynamic = "force-dynamic";

export default async function MembresPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, canEdit, user } = await requireDossierAccess(id);
  const members = await db
    .select({ m: schema.dossierMembers, u: schema.users })
    .from(schema.dossierMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.dossierMembers.userId))
    .where(eq(schema.dossierMembers.dossierId, id));
  const invites = canEdit
    ? await db
        .select()
        .from(schema.invitations)
        .where(and(eq(schema.invitations.dossierId, id), isNull(schema.invitations.acceptedAt)))
        .orderBy(desc(schema.invitations.createdAt))
    : [];

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="card p-0 lg:col-span-2">
        <h2 className="h2 px-5 pt-5">Membres du dossier</h2>
        <p className="px-5 text-sm text-muted">Seuls les membres voient ce dossier. Le cabinet et l&apos;avocat valident les clauses ; les autres consultent et enregistrent les actions.</p>
        <table className="tbl mt-3">
          <tbody>
            {members.map(({ m, u }) => (
              <tr key={m.id}>
                <td>
                  <div className="font-medium">{u.name}</div>
                  <div className="text-xs text-muted">{u.email}</div>
                </td>
                <td>{label(ROLE_LABELS, m.role)}</td>
                <td className="text-right">
                  {canEdit && u.id !== user.id && (
                    <form action={removeMember}>
                      <input type="hidden" name="dossierId" value={id} />
                      <input type="hidden" name="memberId" value={m.id} />
                      <button className="btn-danger text-xs">Retirer</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {invites.length > 0 && (
          <>
            <h3 className="px-5 pt-5 text-sm font-semibold">Invitations en attente</h3>
            <table className="tbl mt-2">
              <tbody>
                {invites.map((i) => (
                  <tr key={i.id}>
                    <td>{i.email}<div className="text-xs text-muted">{label(ROLE_LABELS, i.role)} · {formatDateTime(i.createdAt)}</div></td>
                    <td className="break-all text-xs text-muted">{appUrl()}/invitation/{i.token}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
      {canEdit && (
        <section className="card">
          <h2 className="h2">Inviter une partie</h2>
          <p className="mb-4 text-sm text-muted">Acquéreur, cédant, avocat, expert-comptable. Le lien d&apos;invitation est envoyé par e-mail et affiché ici.</p>
          <ActionForm action={inviteMember} className="space-y-3">
            <input type="hidden" name="dossierId" value={id} />
            <div>
              <label className="lbl">E-mail</label>
              <input name="email" type="email" className="input" required />
            </div>
            <div>
              <label className="lbl">Rôle</label>
              <select name="role" className="input" defaultValue="acquereur">
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </div>
            <SubmitButton>Envoyer l&apos;invitation</SubmitButton>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
