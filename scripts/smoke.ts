// Test de fumée de la logique métier, sur une base PGlite jetable.
// Lancer : npm run smoke
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";

const dir = mkdtempSync(path.join(tmpdir(), "registre-smoke-"));
process.env.DATA_DIR = dir;
process.env.PGLITE_DIR = path.join(dir, "db");
process.env.AUTH_SECRET ??= "smoke-secret-smoke-secret-smoke-secret";
process.env.FILE_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
process.env.EXTRACTION_MODE = "heuristique";
delete process.env.DATABASE_URL;
delete process.env.RESEND_API_KEY;
delete process.env.BLOB_READ_WRITE_TOKEN;

async function main() {
  const { getDb, schema } = await import("../src/lib/db");
  const { createDemoDossier, demoProtocol } = await import("../src/lib/demo");
  const { runExtraction } = await import("../src/lib/extraction");
  const { heuristicExtract } = await import("../src/lib/extraction/heuristic");
  const { runAlerts, applicableThreshold } = await import("../src/lib/alerts");
  const { verifyJournal } = await import("../src/lib/journal");
  const { journalPdf } = await import("../src/lib/pdf");
  const { eq, and } = await import("drizzle-orm");

  assert.equal(applicableThreshold(120), null);
  assert.equal(applicableThreshold(90), 90);
  assert.equal(applicableThreshold(20), 30);
  assert.equal(applicableThreshold(5), 7);
  assert.equal(applicableThreshold(0), 0);
  assert.equal(applicableThreshold(-3), 0);

  const db = await getDb();
  const [cab] = await db.insert(schema.cabinets).values({ name: "Cabinet test" }).returning();
  const [user] = await db
    .insert(schema.users)
    .values({ name: "Testeur", email: "test@example.com", passwordHash: "x", cabinetId: cab.id })
    .returning();

  const dossierId = await createDemoDossier(db, user);
  console.log("✓ dossier de démo créé");

  const { dossier: info, proposals: props } = heuristicExtract({
    filename: "p.txt", mime: "text/plain", content: Buffer.from(""), text: demoProtocol("2026-06-01"),
    closingDate: null, parties: { acquirer: null, seller: null, target: null },
  });
  assert.equal(info.closingDate, "2026-06-01", "date de closing lue dans le document");
  assert.equal(info.seller, "M. Jean Dupont");
  assert.equal(info.acquirer, "Holding Martin Invest SAS");
  assert.equal(info.targetCompany, "Dupont Industrie SAS");
  console.log(`✓ dossier lu dans le protocole : ${info.name} · ${info.seller} → ${info.acquirer} · closing ${info.closingDate}`);
  const types = new Set(props.map((p) => p.type));
  for (const t of ["earn_out", "sequestre", "gap", "non_concurrence", "accompagnement", "credit_vendeur", "ajustement_prix"]) {
    assert.ok(types.has(t as never), `type ${t} détecté`);
  }
  assert.ok(props.some((p) => p.dueDate === "2027-06-01" && p.type === "sequestre"), "séquestre closing + 12 mois");
  assert.ok(props.some((p) => p.dueDate === "2027-06-30" && p.type === "earn_out"), "earn-out date explicite");
  console.log(`✓ heuristique : ${props.length} propositions, types ${[...types].join(", ")}`);

  // Import complet depuis un vrai PDF : crée le dossier et extrait les clauses.
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  let page = pdfDoc.addPage([595, 842]);
  let y = 800;
  for (const line of demoProtocol("2026-03-15").split("\n")) {
    const chunks = line.match(/.{1,95}(\s|$)/g) ?? [""];
    for (const c of chunks) {
      if (y < 50) { page = pdfDoc.addPage([595, 842]); y = 800; }
      page.drawText(c.trimEnd().replace(/[«»]/g, '"'), { x: 40, y, size: 9, font });
      y -= 13;
    }
  }
  const pdfBytes = await pdfDoc.save();
  const { importDossierFromFile } = await import("../src/lib/extraction");
  const imported = await importDossierFromFile(db, user, new File([new Uint8Array(pdfBytes)], "protocole.pdf", { type: "application/pdf" }));
  const [impDossier] = await db.select().from(schema.dossiers).where(eq(schema.dossiers.id, imported.dossierId));
  assert.equal(impDossier.closingDate, "2026-03-15");
  assert.ok(imported.count >= 8, `propositions importées (${imported.count})`);
  console.log(`✓ import PDF : dossier « ${impDossier.name} », closing ${impDossier.closingDate}, ${imported.count} propositions, manquant : ${imported.missing.join(", ") || "rien"}`);

  const [doc] = await db.select().from(schema.documents).where(eq(schema.documents.dossierId, dossierId));
  const res = await runExtraction(db, doc.id, user);
  assert.ok(res.count > 5);
  console.log(`✓ extraction sur document chiffré : ${res.count} propositions`);

  const r1 = await runAlerts(db);
  assert.ok(r1.sent >= 3, `alertes envoyées (${r1.sent})`);
  const r2 = await runAlerts(db);
  assert.equal(r2.sent, 0, "aucune alerte en double");
  console.log(`✓ alertes : ${r1.sent} envoyées, 0 en double au 2e passage`);

  // Relance : alerte J-7 non lue depuis plus de 48 h.
  await db.update(schema.alerts).set({ sentAt: new Date(Date.now() - 3 * 86400_000) }).where(eq(schema.alerts.threshold, 7));
  const r3 = await runAlerts(db);
  assert.ok(r3.reminders >= 1);
  console.log(`✓ relance des alertes non lues : ${r3.reminders}`);

  let check = await verifyJournal(db, dossierId);
  assert.ok(check.ok, "journal intègre");
  console.log(`✓ journal intègre (${check.count} entrées)`);

  const [first] = await db.select().from(schema.journal).where(and(eq(schema.journal.dossierId, dossierId))).limit(1);
  await db.update(schema.journal).set({ message: first.message + " (falsifié)" }).where(eq(schema.journal.id, first.id));
  check = await verifyJournal(db, dossierId);
  assert.equal(check.ok, false, "falsification détectée");
  console.log("✓ falsification du journal détectée");

  const [dossier] = await db.select().from(schema.dossiers).where(eq(schema.dossiers.id, dossierId));
  const rows = await db.select().from(schema.journal).where(eq(schema.journal.dossierId, dossierId));
  const pdf = await journalPdf(dossier, rows, check, "Testeur");
  assert.ok(pdf.length > 1000);
  console.log(`✓ PDF du journal généré (${pdf.length} octets)`);

  const emails = await db.select().from(schema.emails);
  console.log(`✓ ${emails.length} e-mails journalisés, ex. : « ${emails[0]?.subject} »`);
  console.log("\nTous les tests passent.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
    process.exit();
  });
