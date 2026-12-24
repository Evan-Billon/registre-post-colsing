import "server-only";
import type { DB } from "./db";
import { schema } from "./db";
import type { User } from "./db/schema";
import { appendJournal } from "./journal";
import { addDays, addMonths, formatDate, todayISO } from "./dates";
import { sha256 } from "./crypto";
import { storeEncrypted } from "./storage";
import type { ObligationType } from "./labels";

export function demoProtocol(closing: string) {
  return `PROTOCOLE DE CESSION DES ACTIONS DE LA SOCIÉTÉ DUPONT INDUSTRIE SAS
(document fictif de démonstration)

ENTRE : M. Jean Dupont (le « Cédant »)
ET : Holding Martin Invest SAS (l'« Acquéreur »)

La Date de Réalisation est fixée au ${formatDate(closing)}.

Article 3.2 - Ajustement de prix
Le Cédant établira les Comptes de Référence dans un délai de soixante (60) jours à compter de la Date de Réalisation. L'Acquéreur disposera d'un délai de trente (30) jours pour les contester. Le solde sera payé dans les quinze jours suivant l'accord.

Article 3.3 - Complément de prix (earn-out)
Un complément de prix d'un montant maximum de 300 000 € sera dû si l'EBITDA de l'exercice 2026 excède 1 200 000 €. L'Acquéreur notifiera au Cédant le calcul du complément de prix au plus tard le 30/06/2027. Le Cédant disposera de 30 jours à compter de cette notification pour le contester.

Article 4 - Séquestre
Une somme de 500 000 € est placée sous séquestre. Elle sera libérée par moitié douze (12) mois après la Date de Réalisation, et pour le solde vingt-quatre (24) mois après la Date de Réalisation, sous déduction des réclamations en cours.

Article 7 - Garantie d'actif et de passif
La garantie est consentie pour une durée de trente-six (36) mois à compter de la Date de Réalisation, et jusqu'à l'expiration des délais de prescription augmentés de trente jours en matière fiscale et sociale. Toute réclamation devra être notifiée au Cédant dans un délai de trente jours suivant la connaissance du fait générateur. Franchise de 15 000 €, seuil de 5 000 €, plafond de 750 000 €.

Article 9 - Non-concurrence
Le Cédant s'interdit toute activité concurrente pendant une durée de cinq (5) ans à compter de la Date de Réalisation.

Article 10 - Accompagnement
Le Cédant accompagnera l'Acquéreur pendant une période de six (6) mois à compter de la Date de Réalisation.

Article 11 - Crédit vendeur
Une fraction du prix de 400 000 € sera payée au moyen d'un crédit vendeur remboursable en deux échéances de 200 000 €, la première le 31/03/2027 et la seconde le 31/03/2028.
`;
}

export async function createDemoDossier(db: DB, user: User): Promise<string> {
  const today = todayISO();
  const closing = addDays(today, -340);

  const [d] = await db
    .insert(schema.dossiers)
    .values({
      cabinetId: user.cabinetId,
      name: "Cession Dupont Industrie (démo)",
      targetCompany: "Dupont Industrie SAS",
      acquirer: "Holding Martin Invest SAS",
      seller: "M. Jean Dupont",
      closingDate: closing,
      priceEur: 4_200_000,
      notes: "Dossier fictif généré pour la démonstration.",
      createdBy: user.id,
    })
    .returning();
  await db.insert(schema.dossierMembers).values({ dossierId: d.id, userId: user.id, role: "cabinet" });
  await appendJournal(db, {
    dossierId: d.id,
    actor: user,
    type: "dossier_cree",
    message: `Dossier de démonstration créé (closing le ${formatDate(closing)}).`,
  });

  // Protocole fictif, déposé chiffré, pour tester l'extraction.
  const text = Buffer.from(demoProtocol(closing), "utf8");
  const storageKey = await storeEncrypted(`${d.id}/${crypto.randomUUID()}`, text);
  const [doc] = await db
    .insert(schema.documents)
    .values({
      dossierId: d.id,
      kind: "protocole",
      filename: "protocole-dupont-demo.txt",
      mime: "text/plain",
      size: text.length,
      sha256: sha256(text),
      storageKey,
      uploadedBy: user.id,
    })
    .returning();
  await appendJournal(db, {
    dossierId: d.id,
    documentId: doc.id,
    actor: user,
    type: "document_depose",
    message: `Document déposé : « ${doc.filename} » (Protocole de cession).`,
    data: { sha256: doc.sha256 },
  });

  type Seed = {
    type: ObligationType;
    title: string;
    dueDate: string;
    description?: string;
    responsible?: string;
    beneficiary?: string;
    amountEur?: number;
    status?: string;
    sourceRef?: string;
    dateRule?: string;
  };
  const seeds: Seed[] = [
    { type: "ajustement_prix", title: "Paiement du solde de l'ajustement de prix", dueDate: addDays(closing, 105), responsible: "Acquéreur", beneficiary: "Cédant", amountEur: 42_000, status: "soldee", sourceRef: "Article 3.2", dateRule: "closing + 60 j + 30 j + 15 j" },
    { type: "credit_vendeur", title: "Crédit vendeur : 1re échéance", dueDate: addDays(today, -3), responsible: "Holding Martin Invest SAS", beneficiary: "M. Jean Dupont", amountEur: 200_000, sourceRef: "Article 11" },
    { type: "earn_out", title: "Notification du calcul de l'earn-out 2026", dueDate: addDays(today, 5), description: "Complément de prix si EBITDA 2026 > 1,2 M€, plafonné à 300 k€.", responsible: "Holding Martin Invest SAS", beneficiary: "M. Jean Dupont", amountEur: 300_000, sourceRef: "Article 3.3" },
    { type: "sequestre", title: "Libération de la 1re moitié du séquestre", dueDate: addMonths(closing, 12), responsible: "Séquestre (CARPA)", beneficiary: "M. Jean Dupont", amountEur: 250_000, sourceRef: "Article 4", dateRule: "closing + 12 mois" },
    { type: "accompagnement", title: "Fin de l'accompagnement du cédant", dueDate: addMonths(closing, 6), responsible: "M. Jean Dupont", beneficiary: "Holding Martin Invest SAS", sourceRef: "Article 10", status: "soldee", dateRule: "closing + 6 mois" },
    { type: "sequestre", title: "Libération du solde du séquestre", dueDate: addMonths(closing, 24), responsible: "Séquestre (CARPA)", beneficiary: "M. Jean Dupont", amountEur: 250_000, sourceRef: "Article 4", dateRule: "closing + 24 mois" },
    { type: "gap", title: "Fin de la garantie d'actif et de passif (générale)", dueDate: addMonths(closing, 36), description: "Franchise 15 k€, seuil 5 k€, plafond 750 k€. Réclamation à notifier sous 30 j.", responsible: "Holding Martin Invest SAS", beneficiary: "Holding Martin Invest SAS", amountEur: 750_000, sourceRef: "Article 7", dateRule: "closing + 36 mois" },
    { type: "non_concurrence", title: "Fin de l'engagement de non-concurrence", dueDate: addMonths(closing, 60), responsible: "M. Jean Dupont", beneficiary: "Holding Martin Invest SAS", sourceRef: "Article 9", dateRule: "closing + 5 ans" },
  ];

  for (const s of seeds) {
    const [o] = await db
      .insert(schema.obligations)
      .values({
        dossierId: d.id,
        documentId: doc.id,
        type: s.type,
        title: s.title,
        description: s.description ?? null,
        responsible: s.responsible ?? null,
        beneficiary: s.beneficiary ?? null,
        amountEur: s.amountEur ?? null,
        dueDate: s.dueDate,
        dateRule: s.dateRule ?? null,
        sourceRef: s.sourceRef ?? null,
        status: s.status ?? "a_venir",
        validationStatus: "validee",
        version: 1,
        validatedBy: user.id,
        validatedAt: new Date(),
        confidence: "saisie",
      })
      .returning();
    await db.insert(schema.obligationVersions).values({
      obligationId: o.id,
      version: 1,
      snapshot: { ...s },
      changedBy: user.id,
      reason: "Validation initiale",
    });
    await appendJournal(db, {
      dossierId: d.id,
      obligationId: o.id,
      actor: user,
      type: "clause_validee",
      message: `Clause validée : « ${o.title} », échéance le ${formatDate(o.dueDate)}.`,
    });
  }

  // Une proposition en attente de validation.
  await db.insert(schema.obligations).values({
    dossierId: d.id,
    documentId: doc.id,
    type: "credit_vendeur",
    title: "Crédit vendeur : 2e échéance",
    responsible: "Holding Martin Invest SAS",
    beneficiary: "M. Jean Dupont",
    amountEur: 200_000,
    dueDate: addDays(today, 362),
    sourceRef: "Article 11",
    sourceExcerpt: "…et la seconde le 31/03/2028.",
    confidence: "moyenne",
    pointsToCheck: "Vérifier si l'échéance est reportée en cas de réclamation au titre de la garantie.",
    validationStatus: "proposee",
  });

  return d.id;
}
