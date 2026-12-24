import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { verifySignature } from "@/lib/crypto";
import { appendJournal } from "@/lib/journal";
import { appUrl } from "@/lib/env";

export const runtime = "nodejs";

/** Accusé de lecture : lien signé contenu dans chaque e-mail d'alerte. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = new URL(req.url).searchParams.get("s") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id) || !verifySignature(id, s)) return new Response("Lien invalide", { status: 400 });
  const db = await getDb();
  const [row] = await db
    .select({ a: schema.alerts, u: schema.users, o: schema.obligations })
    .from(schema.alerts)
    .innerJoin(schema.users, eq(schema.users.id, schema.alerts.userId))
    .innerJoin(schema.obligations, eq(schema.obligations.id, schema.alerts.obligationId))
    .where(eq(schema.alerts.id, id));
  if (!row) return new Response("Alerte introuvable", { status: 404 });
  const updated = await db
    .update(schema.alerts)
    .set({ readAt: new Date() })
    .where(and(eq(schema.alerts.id, id), isNull(schema.alerts.readAt)))
    .returning();
  if (updated.length) {
    await appendJournal(db, {
      dossierId: row.a.dossierId,
      obligationId: row.a.obligationId,
      actor: row.u,
      type: "alerte_lue",
      message: `${row.u.name} (${row.u.email}) a accusé lecture de l'alerte ${row.a.threshold === 0 ? "jour J" : `J-${row.a.threshold}`} pour « ${row.o.title} ».`,
    });
  }
  return Response.redirect(`${appUrl()}/dossiers/${row.a.dossierId}/obligations/${row.a.obligationId}`, 303);
}
