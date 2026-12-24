import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getDossierAccess } from "@/lib/access";
import { readDecrypted } from "@/lib/storage";
import { appendJournal } from "@/lib/journal";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Introuvable", { status: 404 });
  const db = await getDb();
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, id));
  if (!doc) return new Response("Introuvable", { status: 404 });
  const access = await getDossierAccess(doc.dossierId);
  if (!access) return new Response("Introuvable", { status: 404 });

  const content = await readDecrypted(doc.storageKey);
  await appendJournal(db, {
    dossierId: doc.dossierId,
    documentId: doc.id,
    actor: access.user,
    type: "document_consulte",
    message: `Document consulté : « ${doc.filename} ».`,
  });
  return new Response(new Uint8Array(content), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
