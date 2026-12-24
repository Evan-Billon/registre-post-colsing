export const ROLES = ["cabinet", "avocat", "acquereur", "cedant", "expert_comptable"] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = {
  cabinet: "Conseil M&A (cabinet)",
  avocat: "Avocat",
  acquereur: "Acquéreur / repreneur",
  cedant: "Cédant",
  expert_comptable: "Expert-comptable",
};
/** Rôles autorisés à valider et modifier les clauses, et à gérer les membres. */
export const EDITOR_ROLES: Role[] = ["cabinet", "avocat"];

export const OBLIGATION_TYPES = [
  "earn_out",
  "ajustement_prix",
  "sequestre",
  "gap",
  "non_concurrence",
  "accompagnement",
  "credit_vendeur",
  "autre",
] as const;
export type ObligationType = (typeof OBLIGATION_TYPES)[number];
export const TYPE_LABELS: Record<ObligationType, string> = {
  earn_out: "Earn-out",
  ajustement_prix: "Ajustement de prix",
  sequestre: "Séquestre",
  gap: "Garantie d'actif et de passif",
  non_concurrence: "Non-concurrence",
  accompagnement: "Accompagnement du cédant",
  credit_vendeur: "Crédit vendeur",
  autre: "Autre",
};

export const STATUSES = ["a_venir", "en_cours", "notifiee", "contestee", "soldee", "expiree"] as const;
export type ObligationStatus = (typeof STATUSES)[number];
export const STATUS_LABELS: Record<ObligationStatus, string> = {
  a_venir: "À venir",
  en_cours: "En cours",
  notifiee: "Notifiée",
  contestee: "Contestée",
  soldee: "Soldée",
  expiree: "Expirée",
};
export const CLOSED_STATUSES: ObligationStatus[] = ["soldee", "expiree"];

export const DOCUMENT_KINDS = ["protocole", "gap", "pacte", "avenant", "preuve", "autre"] as const;
export const DOCUMENT_KIND_LABELS: Record<(typeof DOCUMENT_KINDS)[number], string> = {
  protocole: "Protocole de cession",
  gap: "Convention de GAP",
  pacte: "Pacte d'associés",
  avenant: "Avenant",
  preuve: "Pièce justificative",
  autre: "Autre",
};

export const ACTION_KINDS = [
  "notification",
  "reclamation",
  "paiement",
  "liberation",
  "contestation",
  "solde",
  "autre",
] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
export const ACTION_LABELS: Record<ActionKind, string> = {
  notification: "Notification envoyée",
  reclamation: "Réclamation notifiée (GAP)",
  paiement: "Paiement effectué",
  liberation: "Libération de séquestre",
  contestation: "Contestation reçue / émise",
  solde: "Obligation soldée",
  autre: "Autre action",
};
/** Statut appliqué automatiquement après une action. */
export const ACTION_STATUS: Partial<Record<ActionKind, ObligationStatus>> = {
  notification: "notifiee",
  reclamation: "notifiee",
  paiement: "soldee",
  liberation: "soldee",
  contestation: "contestee",
  solde: "soldee",
};

export const ALERT_THRESHOLDS = [90, 30, 7, 0] as const;

export function label<T extends string>(map: Record<T, string>, key: string | null | undefined): string {
  if (!key) return "—";
  return (map as Record<string, string>)[key] ?? key;
}
