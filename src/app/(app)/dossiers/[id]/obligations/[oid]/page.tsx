import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { requireDossierAccess } from "@/lib/access";
import { schema } from "@/lib/db";
import { formatDate, formatDateTime, formatEur, todayISO } from "@/lib/dates";
import { ACTION_KINDS, ACTION_LABELS, ROLE_LABELS, STATUSES, STATUS_LABELS, TYPE_LABELS, label } from "@/lib/labels";
import { DueBadge, StatusBadge } from "@/components/badges";
import { ActionForm, SubmitButton } from "@/components/forms";
import { ObligationFields } from "@/components/obligation-fields";
import { recordAction, updateObligation } from "@/app/actions/obligation";

export const dynamic = "force-dynamic";

const THRESHOLD_LABEL = (t: number) => (t === 0 ? "Jour J" : `J-${t}`);

export default async function ObligationPage({ params }: { params: Promise<{ id: string; oid: string }> }) {
  const { id, oid } = await params;
  const { db, canEdit } = await requireDossierAccess(id);
  if (!/^[0-9a-f-]{36}$/i.test(oid)) notFound();
  const [o] = await db
    .select()
    .from(schema.obligations)
    .where(and(eq(schema.obligations.id, oid), eq(schema.obligations.dossierId, id)));
  if (!o) notFound();

  const [versions, history, alerts, sourceDoc] = await Promise.all([
    db
      .select({ v: schema.obligationVersions, by: schema.users.name })
      .from(schema.obligationVersions)
      .leftJoin(schema.users, eq(schema.users.id, schema.obligationVersions.changedBy))
      .where(eq(schema.obligationVersions.obligationId, oid))
      .orderBy(desc(schema.obligationVersions.version)),
    db.select().from(schema.journal).where(eq(schema.journal.obligationId, oid)).orderBy(asc(schema.journal.seq)),
    db
      .select({ a: schema.alerts, u: schema.users })
      .from(schema.alerts)
      .innerJoin(schema.users, eq(schema.users.id, schema.alerts.userId))
      .where(eq(schema.alerts.obligationId, oid))
      .orderBy(desc(schema.alerts.sentAt)),
    o.documentId
      ? db.select().from(schema.documents).where(eq(schema.documents.id, o.documentId)).then((r) => r[0])
      : Promise.resolve(undefined),
  ]);

  return (
    <div className="space-y-6">
      <Link href={`/dossiers/${id}`} className="link text-sm">← Registre</Link>

      <section className="card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              {label(TYPE_LABELS, o.type)} {o.sourceRef ? `· ${o.sourceRef}` : ""} · version {o.version}
            </p>
            <h2 className="mt-1 text-xl font-semibold">{o.title}</h2>
          </div>
          <StatusBadge status={o.status} />
        </div>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Item k="Échéance"><DueBadge dueDate={o.dueDate} status={o.status} /></Item>
          <Item k="Montant">{formatEur(o.amountEur)}</Item>
          <Item k="Responsable">{o.responsible ?? "—"}</Item>
          <Item k="Bénéficiaire">{o.beneficiary ?? "—"}</Item>
          <Item k="Règle de date">{o.dateRule ?? "—"}</Item>
          <Item k="Alertes à">
            {o.alertRoles?.length ? o.alertRoles.map((r) => label(ROLE_LABELS, r)).join(", ") : "Tous les membres"}
          </Item>
          <Item k="Source">{sourceDoc ? sourceDoc.filename : o.confidence === "saisie" ? "Saisie manuelle" : "—"}</Item>
          <Item k="Validée le">{formatDateTime(o.validatedAt)}</Item>
        </dl>
        {o.description && <p className="mt-4 text-sm">{o.description}</p>}
        {o.sourceExcerpt && (
          <blockquote className="mt-3 border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-sm italic text-slate-700">{o.sourceExcerpt}</blockquote>
        )}
      </section>

      {o.validationStatus === "validee" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="card">
            <h3 className="h2">Enregistrer une action</h3>
            <p className="mb-4 text-sm text-muted">Notification, paiement, libération… L&apos;action et sa pièce sont horodatées au journal de preuve.</p>
            <ActionForm action={recordAction} className="space-y-3" resetOnSuccess>
              <input type="hidden" name="dossierId" value={id} />
              <input type="hidden" name="obligationId" value={o.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="lbl">Action</label>
                  <select name="kind" className="input">
                    {ACTION_KINDS.map((k) => <option key={k} value={k}>{ACTION_LABELS[k]}</option>)}
                  </select>
                </div>
                <div>
                  <label className="lbl">Date</label>
                  <input type="date" name="occurredOn" className="input" defaultValue={todayISO()} required />
                </div>
              </div>
              <div>
                <label className="lbl">Nouveau statut</label>
                <select name="status" className="input" defaultValue="">
                  <option value="">Automatique selon l&apos;action</option>
                  {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
                </select>
              </div>
              <div>
                <label className="lbl">Commentaire</label>
                <textarea name="note" className="input min-h-16" placeholder="ex. LRAR n° 1A 234 567 8901 2" />
              </div>
              <div>
                <label className="lbl">Pièce justificative (facultatif)</label>
                <input type="file" name="proof" className="input" />
              </div>
              <SubmitButton>Enregistrer au journal</SubmitButton>
            </ActionForm>
          </section>

          <section className="card">
            <h3 className="h2">Historique</h3>
            <ol className="mt-3 space-y-3 border-l border-line pl-4">
              {history.map((h) => (
                <li key={h.id} className="text-sm">
                  <p className="text-xs text-muted">{formatDateTime(h.createdAt)} · {h.actorLabel}</p>
                  <p>{h.message}</p>
                </li>
              ))}
            </ol>
            {alerts.length > 0 && (
              <>
                <h4 className="mt-6 text-sm font-semibold">Alertes envoyées</h4>
                <table className="tbl mt-2">
                  <tbody>
                    {alerts.map(({ a, u }) => (
                      <tr key={a.id}>
                        <td>{THRESHOLD_LABEL(a.threshold)}</td>
                        <td>{u.email}</td>
                        <td className="text-xs text-muted">
                          envoyée {formatDateTime(a.sentAt)}
                          {a.readAt ? ` · lue ${formatDateTime(a.readAt)}` : " · non lue"}
                          {a.reminderSentAt ? " · relancée" : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </section>
        </div>
      )}

      {canEdit && o.validationStatus === "validee" && (
        <section className="card">
          <h3 className="h2">Modifier la clause</h3>
          <p className="mb-4 text-sm text-muted">Toute modification crée une nouvelle version avec son motif. Rien n&apos;est écrasé.</p>
          <ActionForm action={updateObligation} className="space-y-4">
            <input type="hidden" name="dossierId" value={id} />
            <input type="hidden" name="obligationId" value={o.id} />
            <ObligationFields d={{ ...o }} />
            <div>
              <label className="lbl">Motif de la modification (obligatoire)</label>
              <input name="reason" className="input" required placeholder="ex. Avenant n° 1 du 12/03/2027" />
            </div>
            <SubmitButton>Enregistrer une nouvelle version</SubmitButton>
          </ActionForm>
        </section>
      )}

      {versions.length > 0 && (
        <section className="card p-0">
          <h3 className="h2 px-5 pt-5">Versions</h3>
          <table className="tbl mt-3">
            <thead><tr><th>Version</th><th>Date</th><th>Par</th><th>Motif</th><th>Échéance</th><th>Montant</th></tr></thead>
            <tbody>
              {versions.map(({ v, by }) => {
                const s = v.snapshot as { dueDate?: string; amountEur?: number | null };
                return (
                  <tr key={v.id}>
                    <td>v{v.version}</td>
                    <td className="whitespace-nowrap">{formatDateTime(v.createdAt)}</td>
                    <td>{by ?? "—"}</td>
                    <td>{v.reason ?? "—"}</td>
                    <td>{formatDate(s.dueDate)}</td>
                    <td>{formatEur(s.amountEur ?? null)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Item({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="lbl">{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}
