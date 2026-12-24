import { ActionForm, SubmitButton } from "@/components/forms";
import { PdfDropzone } from "@/components/pdf-dropzone";
import { createDossier } from "@/app/actions/dossier";
import { todayISO } from "@/lib/dates";
import { extractionMode } from "@/lib/extraction";

export default function NouveauDossierPage() {
  const mode = extractionMode();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="h1">Nouveau dossier</h1>
        <p className="mt-1 text-sm text-muted">
          Déposez le protocole de cession : le dossier est créé et toutes les échéances sont extraites automatiquement (parties, date de closing,
          earn-out, séquestre, GAP, non-concurrence, crédit vendeur…). Il ne vous reste qu&apos;à relire et valider.
        </p>
      </div>

      <section className="card">
        <PdfDropzone mode="import" title="Déposez le protocole de cession (PDF)" />
        <p className="mt-3 text-xs text-muted">
          Extraction {mode === "claude" ? "assistée par Claude" : "heuristique locale (définissez ANTHROPIC_API_KEY pour l'extraction assistée, plus complète)"}.
          Le document est chiffré avant stockage. Les avenants, la GAP et le pacte s&apos;ajoutent ensuite dans l&apos;onglet Documents.
        </p>
      </section>

      <details className="card">
        <summary className="cursor-pointer text-sm font-medium">Créer le dossier sans document (saisie manuelle)</summary>
        <ActionForm action={createDossier} className="mt-4 grid gap-4 md:grid-cols-2">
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
      </details>
    </div>
  );
}
