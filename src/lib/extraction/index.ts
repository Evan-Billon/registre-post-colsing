import "server-only";
import { eq } from "drizzle-orm";
import type { DB } from "../db";
import { schema } from "../db";
import type { User } from "../db/schema";
import { appendJournal } from "../journal";
import { readDecrypted } from "../storage";
import { storeDocument } from "../documents";
import { formatDate, todayISO } from "../dates";
import { extractText } from "./text";
import { heuristicExtract } from "./heuristic";
import type { ExtractionInput, ExtractionResult, Proposal } from "./types";

export function extractionMode(): "claude" | "heuristique" {
  const mode = process.env.EXTRACTION_MODE ?? "auto";
  if (mode === "claude" || mode === "heuristique") return mode;
  return process.env.ANTHROPIC_API_KEY ? "claude" : "heuristique";
}

const MODE_LABEL = { claude: "assistée (Claude)", heuristique: "heuristique" } as const;

async function extract(input: ExtractionInput): Promise<ExtractionResult> {
  if (extractionMode() === "claude") {
    const { claudeExtract } = await import("./claude");
    return claudeExtract(input);
  }
  return heuristicExtract(input);
}

async function insertProposals(db: DB, dossierId: string, documentId: string, proposals: Proposal[]) {
  if (!proposals.length) return;
  await db.insert(schema.obligations).values(
    proposals.map((p) => ({
      dossierId,
      documentId,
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

/** Extraction des clauses d'un document déjà déposé dans un dossier. */
export async function runExtraction(db: DB, documentId: string, user: User) {
  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.id, documentId));
  if (!doc) throw new Error("Document introuvable.");
  const [dossier] = await db.select().from(schema.dossiers).where(eq(schema.dossiers.id, doc.dossierId));

  await db.update(schema.documents).set({ extractionStatus: "en_cours", extractionError: null }).where(eq(schema.documents.id, doc.id));
  const mode = extractionMode();
  try {
    const content = await readDecrypted(doc.storageKey);
    const text = await extractText(content, doc.mime, doc.filename);
    const { proposals } = await extract({
      filename: doc.filename,
      mime: doc.mime,
      content,
      text,
      closingDate: dossier.closingDate,
      parties: { acquirer: dossier.acquirer, seller: dossier.seller, target: dossier.targetCompany },
    });
    await db.transaction(async (tx) => {
      await insertProposals(tx as unknown as DB, doc.dossierId, doc.id, proposals);
      await tx.update(schema.documents).set({ extractionStatus: "faite" }).where(eq(schema.documents.id, doc.id));
      await appendJournal(tx as unknown as DB, {
        dossierId: doc.dossierId,
        documentId: doc.id,
        actor: user,
        type: "extraction",
        message: `Extraction ${MODE_LABEL[mode]} de « ${doc.filename} » : ${proposals.length} clause(s) proposée(s), en attente de validation.`,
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

const TO_COMPLETE = "À compléter";

/**
 * Création d'un dossier directement à partir du protocole : les parties, la date
 * de closing, le prix et les obligations sont lus dans le document.
 */
export async function importDossierFromFile(db: DB, user: User, file: File) {
  const content = Buffer.from(await file.arrayBuffer());
  const mime = file.type || "application/octet-stream";
  const text = await extractText(content, mime, file.name);
  if (extractionMode() === "heuristique" && text.trim().length < 50) {
    throw new Error(
      "Aucun texte lisible dans ce PDF (document scanné ?). L'extraction assistée par Claude (ANTHROPIC_API_KEY) sait lire les PDF scannés.",
    );
  }
  const mode = extractionMode();
  const { dossier: info, proposals } = await extract({
    filename: file.name,
    mime,
    content,
    text,
    closingDate: null,
    parties: { acquirer: null, seller: null, target: null },
  });

  const missing: string[] = [];
  if (!info.targetCompany) missing.push("société cédée");
  if (!info.acquirer) missing.push("acquéreur");
  if (!info.seller) missing.push("cédant");
  if (!info.closingDate) missing.push("date de closing");

  const [dossier] = await db
    .insert(schema.dossiers)
    .values({
      cabinetId: user.cabinetId,
      name: info.name || file.name.replace(/\.[^.]+$/, ""),
      targetCompany: info.targetCompany || TO_COMPLETE,
      acquirer: info.acquirer || TO_COMPLETE,
      seller: info.seller || TO_COMPLETE,
      closingDate: info.closingDate || todayISO(),
      priceEur: info.priceEur,
      notes: missing.length ? `Non trouvé dans le protocole, à compléter : ${missing.join(", ")}.` : null,
      createdBy: user.id,
    })
    .returning();
  await db.insert(schema.dossierMembers).values({ dossierId: dossier.id, userId: user.id, role: "cabinet" });
  await appendJournal(db, {
    dossierId: dossier.id,
    actor: user,
    type: "dossier_cree",
    message: `Dossier « ${dossier.name} » créé à partir de « ${file.name} » (closing le ${formatDate(dossier.closingDate)}).${
      missing.length ? ` Informations non trouvées : ${missing.join(", ")}.` : ""
    }`,
    data: { source: file.name, extracted: info },
  });

  const doc = await storeDocument(dossier.id, file, "protocole", user);
  await insertProposals(db, dossier.id, doc.id, proposals);
  await db.update(schema.documents).set({ extractionStatus: "faite" }).where(eq(schema.documents.id, doc.id));
  await appendJournal(db, {
    dossierId: dossier.id,
    documentId: doc.id,
    actor: user,
    type: "extraction",
    message: `Extraction ${MODE_LABEL[mode]} de « ${doc.filename} » : ${proposals.length} clause(s) proposée(s), en attente de validation.`,
    data: { mode, count: proposals.length },
  });
  return { dossierId: dossier.id, count: proposals.length, missing, mode };
}
