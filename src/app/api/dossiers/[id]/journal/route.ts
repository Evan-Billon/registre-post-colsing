import { asc, eq } from "drizzle-orm";
import { schema } from "@/lib/db";
import { getDossierAccess } from "@/lib/access";
import { appendJournal, verifyJournal } from "@/lib/journal";
import { journalPdf } from "@/lib/pdf";
import { todayISO } from "@/lib/dates";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await getDossierAccess(id);
  if (!access) return new Response("Introuvable", { status: 404 });
  const { db, dossier, user } = access;

  // L'export est lui-même journalisé, avant génération, pour figurer dans le PDF.
  await appendJournal(db, { dossierId: id, actor: user, type: "journal_exporte", message: "Export PDF du journal de preuve." });
  const rows = await db.select().from(schema.journal).where(eq(schema.journal.dossierId, id)).orderBy(asc(schema.journal.seq));
  const integrity = await verifyJournal(db, id);
  const bytes = await journalPdf(dossier, rows, integrity, `${user.name} (${user.email})`);
  const filename = `journal-${dossier.name.replace(/[^\w-]+/g, "-").toLowerCase()}-${todayISO()}.pdf`;
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
