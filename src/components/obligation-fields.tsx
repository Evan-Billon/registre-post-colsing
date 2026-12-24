import { OBLIGATION_TYPES, ROLES, ROLE_LABELS, TYPE_LABELS } from "@/lib/labels";

export type ObligationDefaults = {
  type?: string;
  title?: string;
  description?: string | null;
  responsible?: string | null;
  beneficiary?: string | null;
  amountEur?: number | null;
  dueDate?: string | null;
  dateRule?: string | null;
  alertRoles?: string[];
};

/** Champs d'une obligation, partagés par la validation, la saisie manuelle et la modification. */
export function ObligationFields({ d = {}, compact = false }: { d?: ObligationDefaults; compact?: boolean }) {
  const roles = d.alertRoles ?? [];
  return (
    <div className={`grid gap-3 ${compact ? "md:grid-cols-4" : "md:grid-cols-2"}`}>
      <div>
        <label className="lbl">Type</label>
        <select name="type" className="input" defaultValue={d.type ?? "earn_out"}>
          {OBLIGATION_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </div>
      <div className={compact ? "md:col-span-2" : ""}>
        <label className="lbl">Intitulé</label>
        <input name="title" className="input" defaultValue={d.title ?? ""} required />
      </div>
      <div>
        <label className="lbl">Échéance</label>
        <input type="date" name="dueDate" className="input" defaultValue={d.dueDate ?? ""} />
      </div>
      <div>
        <label className="lbl">Responsable</label>
        <input name="responsible" className="input" defaultValue={d.responsible ?? ""} placeholder="Qui doit agir" />
      </div>
      <div>
        <label className="lbl">Bénéficiaire</label>
        <input name="beneficiary" className="input" defaultValue={d.beneficiary ?? ""} />
      </div>
      <div>
        <label className="lbl">Montant (€)</label>
        <input name="amountEur" className="input" inputMode="decimal" defaultValue={d.amountEur ?? ""} />
      </div>
      <div>
        <label className="lbl">Règle de calcul de la date</label>
        <input name="dateRule" className="input" defaultValue={d.dateRule ?? ""} placeholder="ex. closing + 18 mois" />
      </div>
      <div className={compact ? "md:col-span-4" : "md:col-span-2"}>
        <label className="lbl">Formule, conditions, seuils</label>
        <textarea name="description" className="input min-h-16" defaultValue={d.description ?? ""} />
      </div>
      <fieldset className={compact ? "md:col-span-4" : "md:col-span-2"}>
        <legend className="lbl">Destinataires des alertes (aucun coché = tous les membres)</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {ROLES.map((r) => (
            <label key={r} className="inline-flex items-center gap-1.5">
              <input type="checkbox" name="alertRoles" value={r} defaultChecked={roles.includes(r)} />
              {ROLE_LABELS[r]}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
