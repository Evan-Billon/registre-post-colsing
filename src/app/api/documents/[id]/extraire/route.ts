import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getDossierAccess } from "@/lib/access";
import { runExtraction } from "@/lib/extraction";

export const runtime = "nodejs";
// L'extraction assistée d'un long protocole peut prendre plusieurs minutes.
export const maxDuration = 300;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Introuvable" }, { status: 404 });
  const db = await getDb();
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, id));
  if (!doc) return Response.json({ error: "Introuvable" }, { status: 404 });
  const access = await getDossierAccess(doc.dossierId);
  if (!access) return Response.json({ error: "Introuvable" }, { status: 404 });
  if (!access.canEdit) return Response.json({ error: "Réservé au cabinet et à l'avocat du dossier." }, { status: 403 });
  try {
    const result = await runExtraction(db, doc.id, access.user);
    return Response.json(result);
  } catch (e) {
    console.error("Extraction échouée", e);
    return Response.json({ error: e instanceof Error ? e.message : "Erreur d'extraction" }, { status: 500 });
  }
}
