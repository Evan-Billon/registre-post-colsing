import "server-only";
import { getDb, schema } from "./db";
import { appendJournal } from "./journal";
import { sha256 } from "./crypto";
import { storeEncrypted } from "./storage";
import { DOCUMENT_KINDS, DOCUMENT_KIND_LABELS } from "./labels";

const MAX_FILE = 20 * 1024 * 1024;

/** Dépôt d'un document, chiffré avant stockage. Réutilisé pour les pièces justificatives. */
export async function storeDocument(
  dossierId: string,
  file: File,
  kind: string,
  user: { id: string; name: string },
) {
  if (!file || file.size === 0) throw new Error("Aucun fichier sélectionné.");
  if (file.size > MAX_FILE) throw new Error("Fichier trop volumineux (20 Mo maximum).");
  if (!(DOCUMENT_KINDS as readonly string[]).includes(kind)) throw new Error("Type de document invalide.");
  const db = await getDb();
  const buf = Buffer.from(await file.arrayBuffer());
  const hash = sha256(buf);
  const key = `${dossierId}/${crypto.randomUUID()}`;
  const storageKey = await storeEncrypted(key, buf);
  const [doc] = await db
    .insert(schema.documents)
    .values({
      dossierId,
      kind,
      filename: file.name.slice(0, 200),
      mime: file.type || "application/octet-stream",
      size: file.size,
      sha256: hash,
      storageKey,
      uploadedBy: user.id,
    })
    .returning();
  await appendJournal(db, {
    dossierId,
    documentId: doc.id,
    actor: user,
    type: "document_depose",
    message: `Document déposé : « ${doc.filename} » (${DOCUMENT_KIND_LABELS[kind as keyof typeof DOCUMENT_KIND_LABELS]}), empreinte SHA-256 ${hash.slice(0, 16)}…`,
    data: { filename: doc.filename, sha256: hash, size: doc.size, kind },
  });
  return doc;
}

