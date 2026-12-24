import { getDossierAccess } from "@/lib/access";
import { storeDocument } from "@/lib/documents";
import { runExtraction } from "@/lib/extraction";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Dépôt d'un document ; hors pièces justificatives, l'extraction des clauses suit immédiatement. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getDossierAccess(id);
  if (!access) return Response.json({ error: "Introuvable" }, { status: 404 });
  const fd = await req.formData();
  const file = fd.get("file");
  const kind = typeof fd.get("kind") === "string" ? String(fd.get("kind")) : "protocole";
  if (!(file instanceof File)) return Response.json({ error: "Aucun fichier." }, { status: 400 });

  let documentId: string;
  try {
    const doc = await storeDocument(id, file, kind, access.user);
    documentId = doc.id;
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Dépôt impossible" }, { status: 400 });
  }
  if (kind === "preuve") return Response.json({ documentId, extracted: null });
  try {
    const r = await runExtraction(access.db, documentId, access.user);
    return Response.json({ documentId, extracted: r.count });
  } catch (e) {
    console.error("Extraction échouée", e);
    return Response.json({
      documentId,
      extracted: null,
      error: `Document déposé, mais l'extraction a échoué : ${e instanceof Error ? e.message : e}`,
    });
  }
}
