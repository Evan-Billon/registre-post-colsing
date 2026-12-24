import { getDb } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { importDossierFromFile } from "@/lib/extraction";

export const runtime = "nodejs";
// L'extraction assistée d'un long protocole peut prendre plusieurs minutes.
export const maxDuration = 300;

const ACCEPTED = /\.(pdf|docx|txt)$/i;

/** Crée un dossier à partir du protocole déposé : parties, closing et obligations extraits. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Session expirée, reconnectez-vous." }, { status: 401 });
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Aucun fichier." }, { status: 400 });
  if (!ACCEPTED.test(file.name)) return Response.json({ error: "Formats acceptés : PDF, DOCX, TXT." }, { status: 400 });
  try {
    const db = await getDb();
    return Response.json(await importDossierFromFile(db, user, file));
  } catch (e) {
    console.error("Import échoué", e);
    return Response.json({ error: e instanceof Error ? e.message : "Erreur d'extraction" }, { status: 500 });
  }
}
