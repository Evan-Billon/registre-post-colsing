import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { requireDossierAccess } from "@/lib/access";
import { schema } from "@/lib/db";
import { formatEur } from "@/lib/dates";
import { TYPE_LABELS, label } from "@/lib/labels";
import { ConfidenceBadge, DueBadge, StatusBadge } from "@/components/badges";
import { ActionForm, SubmitButton } from "@/components/forms";
import { ObligationFields } from "@/components/obligation-fields";
import { PdfDropzone } from "@/components/pdf-dropzone";
import { rejectObligation, validateObligation } from "@/app/actions/obligation";

export const dynamic = "force-dynamic";

export default async function RegistrePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, canEdit } = await requireDossierAccess(id);
  const all = await db
    .select()
    .from(schema.obligations)
    .where(eq(schema.obligations.dossierId, id))
    .orderBy(asc(schema.obligations.dueDate), asc(schema.obligations.createdAt));
  const pending = all.filter((o) => o.validationStatus === "proposee");
  const validated = all.filter((o) => o.validationStatus === "validee");
  const rejected = all.filter((o) => o.validationStatus === "rejetee").length;

  return (
    <div className="space-y-8">
      {all.length === 0 && (
        <section className="card">
          <h2 className="h2">Déposez le protocole</h2>
          <p className="mb-4 text-sm text-muted">Toutes les échéances datées sont extraites automatiquement, puis proposées ici pour validation.</p>
          <PdfDropzone mode="upload" dossierId={id} />
        </section>
      )}
      {pending.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="h2">À valider ({pending.length})</h2>
            <p className="text-sm text-muted">
              Propositions issues de l&apos;extraction. L&apos;outil propose, vous décidez : relisez chaque ligne face à l&apos;extrait, corrigez si besoin,
              puis validez. Les alertes ne s&apos;activent qu&apos;après validation.
            </p>
          </div>
          {pending.map((o) => (
            <div key={o.id} className="card border-amber-200">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="font-medium text-ink">{label(TYPE_LABELS, o.type)}</span>
                {o.sourceRef && <span>· {o.sourceRef}</span>}
                <ConfidenceBadge value={o.confidence} />
              </div>
              {o.sourceExcerpt && (
                <blockquote className="mb-3 border-l-4 border-slate-300 bg-slate-50 px-3 py-2 text-sm italic text-slate-700">{o.sourceExcerpt}</blockquote>
              )}
              {o.pointsToCheck && <p className="mb-3 text-sm text-amber-800">À vérifier : {o.pointsToCheck}</p>}
              {canEdit ? (
                <>
                  <ActionForm action={validateObligation}>
                    <input type="hidden" name="dossierId" value={id} />
                    <input type="hidden" name="obligationId" value={o.id} />
                    <ObligationFields compact d={{ ...o, alertRoles: o.alertRoles }} />
                    <div className="mt-3 flex gap-2">
                      <SubmitButton>Valider cette clause</SubmitButton>
                    </div>
                  </ActionForm>
                  <form action={rejectObligation} className="mt-2">
                    <input type="hidden" name="dossierId" value={id} />
                    <input type="hidden" name="obligationId" value={o.id} />
                    <button className="btn-danger text-xs">Écarter la proposition</button>
                  </form>
                </>
              ) : (
                <p className="text-sm text-muted">En attente de validation par le cabinet ou l&apos;avocat.</p>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="card p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-5">
          <div>
            <h2 className="h2">Registre des obligations</h2>
            <p className="text-sm text-muted">
              {validated.length} obligation(s) validée(s), alertes à J-90, J-30, J-7 et le jour même.
              {rejected ? ` ${rejected} proposition(s) écartée(s).` : ""}
            </p>
          </div>
          <div className="flex gap-2">
            <Link href={`/dossiers/${id}/documents`} className="btn-secondary">Ajouter un document</Link>
            {canEdit && <Link href={`/dossiers/${id}/obligations/nouvelle`} className="btn-primary">Saisie manuelle</Link>}
          </div>
        </div>
        {validated.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">
            Aucune obligation validée pour l&apos;instant.
          </p>
        ) : (
          <table className="tbl mt-3">
            <thead>
              <tr>
                <th>Échéance</th>
                <th>Obligation</th>
                <th>Responsable → bénéficiaire</th>
                <th>Montant</th>
                <th>Statut</th>
              </tr>
            </thead>
            <tbody>
              {validated.map((o) => (
                <tr key={o.id}>
                  <td className="whitespace-nowrap"><DueBadge dueDate={o.dueDate} status={o.status} /></td>
                  <td>
                    <Link href={`/dossiers/${id}/obligations/${o.id}`} className="link font-medium">{o.title}</Link>
                    <div className="text-xs text-muted">
                      {label(TYPE_LABELS, o.type)}
                      {o.sourceRef ? ` · ${o.sourceRef}` : ""}
                      {o.version > 1 ? ` · v${o.version}` : ""}
                    </div>
                  </td>
                  <td className="text-sm">{o.responsible ?? "—"} → {o.beneficiary ?? "—"}</td>
                  <td className="whitespace-nowrap">{formatEur(o.amountEur)}</td>
                  <td><StatusBadge status={o.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
