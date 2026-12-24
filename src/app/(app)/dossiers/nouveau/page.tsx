import { ActionForm, SubmitButton } from "@/components/forms";
import { createDossier } from "@/app/actions/dossier";
import { todayISO } from "@/lib/dates";

export default function NouveauDossierPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="h1">Nouveau dossier</h1>
      <p className="mt-1 text-sm text-muted">À créer au closing. Vous serez membre du dossier en tant que cabinet ; invitez ensuite les autres parties.</p>
      <ActionForm action={createDossier} className="card mt-6 grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <label className="lbl">Nom du dossier</label>
          <input name="name" className="input" required placeholder="ex. Cession Dupont Industrie" />
        </div>
        <div>
          <label className="lbl">Société cédée</label>
          <input name="targetCompany" className="input" required />
        </div>
        <div>
          <label className="lbl">Date de closing (réalisation)</label>
          <input name="closingDate" type="date" className="input" required defaultValue={todayISO()} />
        </div>
        <div>
          <label className="lbl">Acquéreur</label>
          <input name="acquirer" className="input" required />
        </div>
        <div>
          <label className="lbl">Cédant</label>
          <input name="seller" className="input" required />
        </div>
        <div>
          <label className="lbl">Prix de cession (€, facultatif)</label>
          <input name="priceEur" className="input" inputMode="decimal" />
        </div>
        <div className="md:col-span-2">
          <label className="lbl">Notes</label>
          <textarea name="notes" className="input min-h-20" />
        </div>
        <div className="md:col-span-2">
          <SubmitButton>Créer le dossier</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
