import type { ObligationType } from "../labels";

export type Proposal = {
  type: ObligationType;
  title: string;
  description: string | null;
  responsible: string | null;
  beneficiary: string | null;
  amountEur: number | null;
  dueDate: string | null;
  dateRule: string | null;
  sourceExcerpt: string | null;
  sourceRef: string | null;
  confidence: "faible" | "moyenne" | "elevee";
  pointsToCheck: string | null;
};

/** Informations du dossier lues dans le document (toutes facultatives). */
export type DossierInfo = {
  name: string | null;
  targetCompany: string | null;
  acquirer: string | null;
  seller: string | null;
  closingDate: string | null;
  priceEur: number | null;
};

export type ExtractionResult = { dossier: DossierInfo; proposals: Proposal[] };

export type ExtractionInput = {
  filename: string;
  mime: string;
  content: Buffer;
  text: string;
  /** Date de closing connue (dossier existant). Absente : à déduire du document. */
  closingDate: string | null;
  parties: { acquirer: string | null; seller: string | null; target: string | null };
};
