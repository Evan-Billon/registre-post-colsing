import { desc, eq } from "drizzle-orm";
import { requireDossierAccess } from "@/lib/access";
import { schema } from "@/lib/db";
import { formatDateTime } from "@/lib/dates";
import { verifyJournal } from "@/lib/journal";

export const dynamic = "force-dynamic";

const TYPE_LABELS: Record<string, string> = {
  dossier_cree: "Dossier",
  dossier_statut: "Dossier",
  dossier_modifie: "Dossier",
  document_depose: "Document",
  document_consulte: "Accès",
  extraction: "Extraction",
  clause_validee: "Validation",
  clause_rejetee: "Validation",
  clause_modifiee: "Modification",
  action: "Action",
  alerte_envoyee: "Alerte",
  relance_envoyee: "Relance",
  alerte_lue: "Accusé de lecture",
  invitation_envoyee: "Membres",
  membre_ajoute: "Membres",
  membre_retire: "Membres",
  journal_exporte: "Export",
};

export default async function JournalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { db } = await requireDossierAccess(id);
  const rows = await db.select().from(schema.journal).where(eq(schema.journal.dossierId, id)).orderBy(desc(schema.journal.seq));
  const check = await verifyJournal(db, id);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className={`rounded-lg border px-3 py-2 text-sm ${check.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`}
        >
          {check.ok
            ? `Chaîne d'intégrité vérifiée : ${check.count} entrée(s), chacune scellée par le hash SHA-256 de la précédente.`
            : `Chaîne d'intégrité ROMPUE à l'entrée n° ${check.brokenAt} : le journal a été altéré.`}
        </div>
        <a href={`/api/dossiers/${id}/journal`} className="btn-primary">Exporter en PDF</a>
      </div>
      <section className="card p-0">
        <table className="tbl">
          <thead><tr><th>Horodatage</th><th>Catégorie</th><th>Auteur</th><th>Événement</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap text-xs">{formatDateTime(r.createdAt)}</td>
                <td className="whitespace-nowrap text-xs">{TYPE_LABELS[r.type] ?? r.type}</td>
                <td className="whitespace-nowrap text-xs">{r.actorLabel}</td>
                <td className="text-sm">
                  {r.message}
                  <div className="font-mono text-[10px] text-muted">#{r.seq} · {r.hash.slice(0, 20)}…</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
