import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import type { DB } from "./db";
import { schema } from "./db";
import { sha256 } from "./crypto";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

export type JournalInput = {
  dossierId: string;
  type: string;
  message: string;
  actor?: { id: string; name: string } | null;
  actorLabel?: string;
  obligationId?: string | null;
  documentId?: string | null;
  data?: Record<string, unknown> | null;
};

function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`)
    .join(",")}}`;
}

export function computeHash(prevHash: string | null, e: {
  dossierId: string;
  obligationId: string | null;
  documentId: string | null;
  actorId: string | null;
  actorLabel: string;
  type: string;
  message: string;
  data: unknown;
  createdAt: Date;
}): string {
  return sha256(
    (prevHash ?? "") +
      stable({
        dossierId: e.dossierId,
        obligationId: e.obligationId,
        documentId: e.documentId,
        actorId: e.actorId,
        actorLabel: e.actorLabel,
        type: e.type,
        message: e.message,
        data: e.data ?? null,
        createdAt: e.createdAt.toISOString(),
      }),
  );
}

/**
 * Ajoute une entrée au journal de preuve. Chaque entrée contient le hash de la
 * précédente : toute modification ou suppression a posteriori casse la chaîne.
 */
export async function appendJournal(db: DB | Tx, input: JournalInput) {
  const run = async (tx: Tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.dossierId}))`);
    const [last] = await tx
      .select({ hash: schema.journal.hash })
      .from(schema.journal)
      .where(eq(schema.journal.dossierId, input.dossierId))
      .orderBy(desc(schema.journal.seq))
      .limit(1);
    const prevHash = last?.hash ?? null;
    const entry = {
      dossierId: input.dossierId,
      obligationId: input.obligationId ?? null,
      documentId: input.documentId ?? null,
      actorId: input.actor?.id ?? null,
      actorLabel: input.actor?.name ?? input.actorLabel ?? "Système",
      type: input.type,
      message: input.message,
      data: input.data ?? null,
      createdAt: new Date(),
    };
    await tx.insert(schema.journal).values({ ...entry, prevHash, hash: computeHash(prevHash, entry) });
  };
  // Dans une transaction existante, transaction() crée un savepoint : le verrou reste valable.
  await (db as DB).transaction(async (tx) => run(tx));
}

/** Vérifie l'intégrité de la chaîne de hash d'un dossier. */
export async function verifyJournal(db: DB, dossierId: string) {
  const rows = await db
    .select()
    .from(schema.journal)
    .where(eq(schema.journal.dossierId, dossierId))
    .orderBy(asc(schema.journal.seq));
  let prev: string | null = null;
  for (const r of rows) {
    const expected = computeHash(prev, {
      dossierId: r.dossierId,
      obligationId: r.obligationId,
      documentId: r.documentId,
      actorId: r.actorId,
      actorLabel: r.actorLabel,
      type: r.type,
      message: r.message,
      data: r.data,
      createdAt: r.createdAt,
    });
    if (r.prevHash !== prev || r.hash !== expected) {
      return { ok: false as const, brokenAt: r.seq, count: rows.length };
    }
    prev = r.hash;
  }
  return { ok: true as const, count: rows.length, lastHash: prev };
}
