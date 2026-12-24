import "server-only";
import { eq } from "drizzle-orm";
import type { DB } from "../db";
import { schema } from "../db";
import type { User } from "../db/schema";
import { appendJournal } from "../journal";
import { readDecrypted } from "../storage";
import { extractText } from "./text";
import { heuristicExtract } from "./heuristic";
import type { Proposal } from "./types";

export function extractionMode(): "claude" | "heuristique" {
  const mode = process.env.EXTRACTION_MODE ?? "auto";
  if (mode === "claude" || mode === "heuristique") return mode;
  return process.env.ANTHROPIC_API_KEY ? "claude" : "heuristique";
}

export async function runExtraction(db: DB, documentId: string, user: User) {
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, documentId));
  if (!doc) throw new Error("Document introuvable.");
  const [dossier] = await db.select().from(schema.dossiers).where(eq(schema.dossiers.id, doc.dossierId));

  await db.update(schema.documents).set({ extractionStatus: "en_cours", extractionError: null }).where(eq(schema.documents.id, doc.id));
  const mode = extractionMode();
  try {
    const content = await readDecrypted(doc.storageKey);
    const text = await extractText(content, doc.mime, doc.filename);
    const input = {
      filename: doc.filename,
      mime: doc.mime,
      content,
      text,
      closingDate: dossier.closingDate,
      parties: { acquirer: dossier.acquirer, seller: dossier.seller, target: dossier.targetCompany },
    };
    let proposals: Proposal[];
    if (mode === "claude") {
      const { claudeExtract } = await import("./claude");
      proposals = await claudeExtract(input);
    } else {
      proposals = heuristicExtract(input);
    }
    await db.transaction(async (tx) => {
      if (proposals.length) {
        await tx.insert(schema.obligations).values(
          proposals.map((p) => ({
            dossierId: doc.dossierId,
            documentId: doc.id,
            type: p.type,
            title: p.title,
            description: p.description,
            responsible: p.responsible,
            beneficiary: p.beneficiary,
            amountEur: p.amountEur,
            dueDate: p.dueDate,
            dateRule: p.dateRule,
            sourceExcerpt: p.sourceExcerpt,
            sourceRef: p.sourceRef,
            confidence: p.confidence,
            pointsToCheck: p.pointsToCheck,
            validationStatus: "proposee",
          })),
        );
      }
      await tx.update(schema.documents).set({ extractionStatus: "faite" }).where(eq(schema.documents.id, doc.id));
      await appendJournal(tx as unknown as DB, {
        dossierId: doc.dossierId,
        documentId: doc.id,
        actor: user,
        type: "extraction",
        message: `Extraction ${mode === "claude" ? "assistée (Claude)" : "heuristique"} de « ${doc.filename} » : ${proposals.length} clause(s) proposée(s), en attente de validation.`,
        data: { mode, count: proposals.length },
      });
    });
    return { count: proposals.length, mode };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.update(schema.documents).set({ extractionStatus: "erreur", extractionError: message }).where(eq(schema.documents.id, doc.id));
    throw e;
  }
}
