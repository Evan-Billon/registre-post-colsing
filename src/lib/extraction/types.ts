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

export type ExtractionInput = {
  filename: string;
  mime: string;
  content: Buffer;
  text: string;
  closingDate: string;
  parties: { acquirer: string; seller: string; target: string };
};
