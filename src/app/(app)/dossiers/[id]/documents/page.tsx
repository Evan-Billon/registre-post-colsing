import { desc, eq } from "drizzle-orm";
import { requireDossierAccess } from "@/lib/access";
import { schema } from "@/lib/db";
import { formatDateTime } from "@/lib/dates";
import { DOCUMENT_KIND_LABELS, label } from "@/lib/labels";
import { extractionMode } from "@/lib/extraction";
import { PdfDropzone } from "@/components/pdf-dropzone";
import { ExtractButton } from "@/components/extract-button";

export const dynamic = "force-dynamic";

const EXTRACTION_STATUS: Record<string, string> = {
  aucune: "",
  en_cours: "extraction en cours…",
  faite: "extraction faite",
  erreur: "erreur d'extraction",
};

export default async function DocumentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db, canEdit } = await requireDossierAccess(id);
  const docs = await db.select().from(schema.documents).where(eq(schema.documents.dossierId, id)).orderBy(desc(schema.documents.createdAt));
  const mode = extractionMode();

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className="card lg:col-span-1">
        <h2 className="h2">Déposer un document</h2>
        <p className="mb-4 text-sm text-muted">
          Protocole, GAP, pacte, avenants : les clauses datées sont extraites dès le dépôt. Chiffré (AES-256-GCM) avant stockage ; empreinte SHA-256 inscrite au journal.
        </p>
        <PdfDropzone mode="upload" dossierId={id} withKind title="Déposez un document" />
        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-muted">
          Mode d&apos;extraction actuel : <strong>{mode === "claude" ? "assistée par Claude" : "heuristique locale (sans IA)"}</strong>.
          {mode !== "claude" && " Définissez ANTHROPIC_API_KEY pour l'extraction assistée."} Dans tous les cas, chaque clause doit être validée à la main.
        </p>
      </section>

      <section className="card p-0 lg:col-span-2">
        <h2 className="h2 px-5 pt-5">Documents du dossier</h2>
        {docs.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">Aucun document. Vous pouvez aussi saisir les obligations manuellement depuis le registre.</p>
        ) : (
          <table className="tbl mt-3">
            <thead><tr><th>Document</th><th>Déposé le</th><th></th></tr></thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td>
                    <a href={`/api/documents/${d.id}`} className="link font-medium">{d.filename}</a>
                    <div className="text-xs text-muted">
                      {label(DOCUMENT_KIND_LABELS, d.kind)} · {(d.size / 1024).toFixed(0)} Ko · SHA-256 {d.sha256.slice(0, 12)}…
                      {EXTRACTION_STATUS[d.extractionStatus] ? ` · ${EXTRACTION_STATUS[d.extractionStatus]}` : ""}
                    </div>
                    {d.extractionError && <div className="text-xs text-red-700">{d.extractionError}</div>}
                  </td>
                  <td className="whitespace-nowrap text-xs">{formatDateTime(d.createdAt)}</td>
                  <td className="text-right">
                    {canEdit && d.kind !== "preuve" && (
                      <ExtractButton documentId={d.id} dossierId={id} done={d.extractionStatus === "faite"} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
