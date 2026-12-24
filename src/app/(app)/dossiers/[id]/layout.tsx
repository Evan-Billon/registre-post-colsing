import { and, count, eq } from "drizzle-orm";
import { requireDossierAccess } from "@/lib/access";
import { schema } from "@/lib/db";
import { formatDate, formatEur } from "@/lib/dates";
import { ROLE_LABELS, label } from "@/lib/labels";
import { DossierTabs } from "@/components/dossier-tabs";
import { closeDossier, updateDossier } from "@/app/actions/dossier";
import { ActionForm, SubmitButton } from "@/components/forms";

export default async function DossierLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { dossier, role, canEdit, db } = await requireDossierAccess(id);
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.obligations)
    .where(and(eq(schema.obligations.dossierId, id), eq(schema.obligations.validationStatus, "proposee")));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="h1">
            {dossier.name}
            {dossier.status !== "actif" && <span className="ml-2 rounded bg-zinc-200 px-2 py-0.5 align-middle text-xs font-medium text-zinc-700">clos</span>}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {dossier.targetCompany} · Acquéreur : {dossier.acquirer} · Cédant : {dossier.seller} · Closing le {formatDate(dossier.closingDate)}
            {dossier.priceEur ? ` · Prix ${formatEur(dossier.priceEur)}` : ""}
          </p>
          <p className="mt-0.5 text-xs text-muted">Votre rôle : {label(ROLE_LABELS, role)}</p>
        </div>
        {canEdit && (
          <form action={closeDossier}>
            <input type="hidden" name="dossierId" value={id} />
            <button className="btn-secondary text-xs">{dossier.status === "actif" ? "Clore le dossier" : "Réactiver le dossier"}</button>
          </form>
        )}
      </div>
      {dossier.notes?.startsWith("Non trouvé") && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {dossier.notes} Complétez via « Modifier les informations du dossier ».
        </p>
      )}
      {canEdit && (
        <details className="card py-3">
          <summary className="cursor-pointer text-sm font-medium">Modifier les informations du dossier</summary>
          <ActionForm action={updateDossier} className="mt-4 grid gap-3 md:grid-cols-3">
            <input type="hidden" name="dossierId" value={id} />
            <div><label className="lbl">Nom du dossier</label><input name="name" className="input" defaultValue={dossier.name} required /></div>
            <div><label className="lbl">Société cédée</label><input name="targetCompany" className="input" defaultValue={dossier.targetCompany} required /></div>
            <div><label className="lbl">Date de closing</label><input name="closingDate" type="date" className="input" defaultValue={dossier.closingDate} required /></div>
            <div><label className="lbl">Acquéreur</label><input name="acquirer" className="input" defaultValue={dossier.acquirer} required /></div>
            <div><label className="lbl">Cédant</label><input name="seller" className="input" defaultValue={dossier.seller} required /></div>
            <div><label className="lbl">Prix (€)</label><input name="priceEur" className="input" defaultValue={dossier.priceEur ?? ""} /></div>
            <div className="md:col-span-3"><label className="lbl">Notes</label><textarea name="notes" className="input min-h-14" defaultValue={dossier.notes ?? ""} /></div>
            <div className="md:col-span-3"><SubmitButton>Enregistrer</SubmitButton></div>
          </ActionForm>
        </details>
      )}
      <DossierTabs id={id} pending={n} />
      {children}
    </div>
  );
}
