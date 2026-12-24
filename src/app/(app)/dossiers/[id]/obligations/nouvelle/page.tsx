import Link from "next/link";
import { requireDossierAccess } from "@/lib/access";
import { ActionForm, SubmitButton } from "@/components/forms";
import { ObligationFields } from "@/components/obligation-fields";
import { createManualObligation } from "@/app/actions/obligation";

export default async function NouvelleObligationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { canEdit } = await requireDossierAccess(id);
  if (!canEdit) return <p className="card text-sm">Saisie réservée au cabinet et à l&apos;avocat du dossier.</p>;
  return (
    <div className="max-w-3xl">
      <h2 className="h2">Saisie manuelle guidée</h2>
      <p className="mb-4 text-sm text-muted">
        Pour les clients qui refusent le dépôt du protocole : saisissez l&apos;obligation à partir de la clause. Elle est validée à l&apos;enregistrement.
      </p>
      <ActionForm action={createManualObligation} className="card space-y-4">
        <input type="hidden" name="dossierId" value={id} />
        <ObligationFields />
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="lbl">Référence de la clause</label>
            <input name="sourceRef" className="input" placeholder="ex. Article 3.3" />
          </div>
          <div>
            <label className="lbl">Extrait de la clause (facultatif)</label>
            <input name="sourceExcerpt" className="input" />
          </div>
        </div>
        <div className="flex gap-2">
          <SubmitButton>Enregistrer et activer les alertes</SubmitButton>
          <Link href={`/dossiers/${id}`} className="btn-secondary">Annuler</Link>
        </div>
      </ActionForm>
    </div>
  );
}
