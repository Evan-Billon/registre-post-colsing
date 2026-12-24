import { desc, eq, inArray, or } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { formatDateTime } from "@/lib/dates";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  envoye: "Envoyé",
  journalise: "Journalisé (aucun fournisseur e-mail configuré)",
  erreur: "Erreur",
};

export default async function EnvoisPage() {
  const user = await requireUser();
  const db = await getDb();
  const memberships = await db
    .select({ id: schema.dossierMembers.dossierId })
    .from(schema.dossierMembers)
    .where(eq(schema.dossierMembers.userId, user.id));
  const ids = memberships.map((m) => m.id);
  const rows = await db
    .select()
    .from(schema.emails)
    .where(ids.length ? or(inArray(schema.emails.dossierId, ids), eq(schema.emails.toEmail, user.email)) : eq(schema.emails.toEmail, user.email))
    .orderBy(desc(schema.emails.createdAt))
    .limit(200);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">E-mails envoyés</h1>
        <p className="text-sm text-muted">
          Alertes, relances et invitations de vos dossiers. Sans clé Resend configurée, les e-mails ne partent pas mais restent consultables ici,
          ce qui est pratique pour tester en local.
        </p>
      </div>
      {rows.length === 0 && <p className="card text-sm text-muted">Aucun e-mail pour l&apos;instant.</p>}
      {rows.map((m) => (
        <details key={m.id} className="card">
          <summary className="cursor-pointer">
            <span className="font-medium">{m.subject}</span>
            <span className="ml-2 text-xs text-muted">
              à {m.toEmail} · {formatDateTime(m.createdAt)} · {STATUS[m.status] ?? m.status}
              {m.error ? ` (${m.error})` : ""}
            </span>
          </summary>
          <pre className="mt-3 whitespace-pre-wrap font-sans text-sm text-ink">{m.bodyText}</pre>
        </details>
      ))}
    </div>
  );
}
