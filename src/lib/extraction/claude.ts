import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { isISODate } from "../dates";
import { OBLIGATION_TYPES } from "../labels";
import type { ExtractionInput, ExtractionResult } from "./types";

const ObligationSchema = z.object({
  type: z.enum(OBLIGATION_TYPES),
  titre: z.string(),
  description: z.string(),
  responsable: z.string().nullable(),
  beneficiaire: z.string().nullable(),
  montant_eur: z.number().nullable(),
  date_echeance: z.string().nullable(),
  regle_de_date: z.string().nullable(),
  extrait_source: z.string(),
  reference_clause: z.string().nullable(),
  confiance: z.enum(["faible", "moyenne", "elevee"]),
  points_a_verifier: z.string().nullable(),
});
const DossierSchema = z.object({
  nom_dossier: z.string().nullable(),
  societe_cedee: z.string().nullable(),
  acquereur: z.string().nullable(),
  cedant: z.string().nullable(),
  date_closing: z.string().nullable(),
  prix_eur: z.number().nullable(),
});
const ResultSchema = z.object({ dossier: DossierSchema, obligations: z.array(ObligationSchema) });

const SYSTEM = `Tu assistes un conseil M&A français qui suit les obligations post-closing d'une cession de PME.
On te donne un document contractuel (protocole de cession, convention de garantie d'actif et de passif, pacte, avenant).
Ta tâche :
1. Identifier le dossier (champ dossier) : nom court du dossier (ex. « Cession Dupont Industrie »), société cédée, acquéreur(s), cédant(s), date de closing (date de réalisation, de transfert de propriété ou de signature réitérative) au format AAAA-MM-JJ, prix de cession en euros. null si l'information n'est pas dans le document.
2. Relever toutes les obligations DATÉES qui courent après le closing, pour qu'un humain les valide une par une.

Types à relever : earn_out (complément de prix : période de référence, date de notification du calcul, délai de contestation, date de paiement), ajustement_prix (établissement des comptes de référence, délai de contestation, paiement du solde), sequestre (chaque date de libération et son montant), gap (durée de la garantie, délai de notification d'une réclamation, prescription fiscale et sociale, seuil, franchise, plafond), non_concurrence (date de fin), accompagnement (fin de la période d'accompagnement du cédant), credit_vendeur (chaque échéance de remboursement), autre (toute autre obligation datée pertinente).

Règles :
- Une entrée par échéance : un séquestre libéré en deux tranches donne deux entrées ; un earn-out sur trois exercices donne une entrée par notification.
- date_echeance au format AAAA-MM-JJ. Si la date est relative (« 18 mois à compter de la Date de Réalisation »), calcule-la à partir de la date de closing (celle fournie, sinon celle que tu as trouvée dans le document) et explique le calcul dans regle_de_date. Si elle dépend d'un événement inconnu (approbation des comptes, réception d'une notification), donne ta meilleure estimation prudente (la plus tôt raisonnable), mets confiance « faible » et explique dans points_a_verifier.
- description : la formule, les conditions, seuil, franchise et plafond éventuels, en une à trois phrases.
- responsable : la partie qui doit agir ; beneficiaire : la partie qui en profite. Utilise les noms des parties.
- extrait_source : citation exacte et courte de la clause ; reference_clause : numéro d'article si présent.
- N'invente rien. Ne présente aucune interprétation juridique comme certaine : signale les ambiguïtés dans points_a_verifier.
- Rédige en français.`;

export async function claudeExtract(input: ExtractionInput): Promise<ExtractionResult> {
  const client = new Anthropic();
  const isPdf = input.mime === "application/pdf" || input.filename.toLowerCase().endsWith(".pdf");
  const known = (v: string | null) => v ?? "inconnu(e) : à lire dans le document";
  const context = `Date de closing (réalisation) : ${known(input.closingDate)}
Société cédée : ${known(input.parties.target)}
Acquéreur : ${known(input.parties.acquirer)}
Cédant : ${known(input.parties.seller)}
Fichier : ${input.filename}

Identifie le dossier et relève toutes les obligations datées post-closing de ce document.`;

  const content: Anthropic.Beta.BetaContentBlockParam[] = isPdf
    ? [
        {
          type: "document",
          source: { type: "base64", media_type: "application/pdf", data: input.content.toString("base64") },
        },
        { type: "text", text: context },
      ]
    : [{ type: "text", text: `<document>\n${input.text}\n</document>\n\n${context}` }];

  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "high", format: betaZodOutputFormat(ResultSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Le modèle a refusé d'analyser ce document. Utilisez la saisie manuelle.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("Document trop long pour une extraction complète. Découpez-le ou complétez manuellement.");
  }
  const parsed = response.parsed_output;
  if (!parsed) throw new Error("Réponse d'extraction illisible.");

  const d = parsed.dossier;
  const proposals = parsed.obligations.map((o) => ({
    type: o.type,
    title: o.titre,
    description: o.description || null,
    responsible: o.responsable,
    beneficiary: o.beneficiaire,
    amountEur: o.montant_eur,
    dueDate: isISODate(o.date_echeance) ? o.date_echeance : null,
    dateRule: o.regle_de_date,
    sourceExcerpt: o.extrait_source,
    sourceRef: o.reference_clause,
    confidence: o.confiance,
    pointsToCheck: o.points_a_verifier,
  }));
  return {
    dossier: {
      name: d.nom_dossier,
      targetCompany: d.societe_cedee,
      acquirer: d.acquereur,
      seller: d.cedant,
      closingDate: isISODate(d.date_closing) ? d.date_closing : null,
      priceEur: d.prix_eur,
    },
    proposals,
  };
}
