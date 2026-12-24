import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { daysBetween, formatEur, todayISO } from "@/lib/dates";
import { CLOSED_STATUSES, TYPE_LABELS, label, type ObligationStatus } from "@/lib/labels";
import { DueBadge, StatusBadge } from "@/components/badges";
import { ActionForm, SubmitButton } from "@/components/forms";
import { PdfDropzone } from "@/components/pdf-dropzone";
import { createDemo, runAlertsNow } from "@/app/actions/dossier";

export const dynamic = "force-dynamic";

export default async function PortefeuillePage() {
  const user = await requireUser();
  const db = await getDb();
  const today = todayISO();

  const dossiers = await db
    .select({ d: schema.dossiers, role: schema.dossierMembers.role })
    .from(schema.dossierMembers)
    .innerJoin(schema.dossiers, eq(schema.dossiers.id, schema.dossierMembers.dossierId))
    .where(eq(schema.dossierMembers.userId, user.id));
  const ids = dossiers.map((r) => r.d.id);
  const obligations = ids.length
    ? await db.select().from(schema.obligations).where(and(inArray(schema.obligations.dossierId, ids)))
    : [];

  const open = obligations.filter(
    (o) => o.validationStatus === "validee" && o.dueDate && !CLOSED_STATUSES.includes(o.status as ObligationStatus),
  );
  const withDays = open.map((o) => ({ o, days: daysBetween(today, o.dueDate!) }));
  const upcoming = withDays.filter((x) => x.days >= 0 && x.days <= 90).sort((a, b) => a.days - b.days);
  const overdue = withDays.filter((x) => x.days < 0).sort((a, b) => a.days - b.days);
  const pending = obligations.filter((o) => o.validationStatus === "proposee");
  const dossierName = new Map(dossiers.map((r) => [r.d.id, r.d.name]));

  const risk = dossiers
    .filter((r) => r.d.status === "actif")
    .map((r) => {
      const mine = withDays.filter((x) => x.o.dossierId === r.d.id);
      const reasons: string[] = [];
      const late = mine.filter((x) => x.days < 0).length;
      const soon = mine.filter((x) => x.days >= 0 && x.days <= 7).length;
      const contested = mine.filter((x) => x.o.status === "contestee").length;
      const toValidate = pending.filter((o) => o.dossierId === r.d.id).length;
      const validated = obligations.filter((o) => o.dossierId === r.d.id && o.validationStatus === "validee").length;
      if (late) reasons.push(`${late} échéance(s) dépassée(s)`);
      if (soon) reasons.push(`${soon} échéance(s) sous 7 jours`);
      if (contested) reasons.push(`${contested} contestation(s)`);
      if (toValidate) reasons.push(`${toValidate} clause(s) à valider`);
      if (!validated) reasons.push("aucune obligation validée : aucune alerte active");
      return { d: r.d, reasons, score: late * 100 + soon * 10 + contested * 5 + toValidate + (validated ? 0 : 3) };
    })
    .filter((x) => x.reasons.length)
    .sort((a, b) => b.score - a.score);

  const amount90 = upcoming.reduce((s, x) => s + (x.o.amountEur ?? 0), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="h1">Portefeuille</h1>
          <p className="text-sm text-muted">Tous vos dossiers, les échéances des 90 prochains jours et les dossiers à risque.</p>
        </div>
        <div className="flex gap-2">
          <ActionForm action={runAlertsNow}>
            <SubmitButton className="btn-secondary" pendingText="Envoi…">Lancer les alertes maintenant</SubmitButton>
          </ActionForm>
          <Link href="/dossiers/nouveau" className="btn-primary h-fit">Nouveau dossier</Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Dossiers actifs" value={dossiers.filter((r) => r.d.status === "actif").length} />
        <Kpi label="Échéances sous 90 jours" value={upcoming.length} sub={amount90 ? `${formatEur(amount90)} en jeu` : undefined} />
        <Kpi label="Échéances dépassées" value={overdue.length} tone={overdue.length ? "red" : undefined} />
        <Kpi label="Clauses à valider" value={pending.length} tone={pending.length ? "amber" : undefined} />
      </div>

      {dossiers.length === 0 && (
        <div className="card text-center">
          <p className="h2">Aucun dossier pour l&apos;instant</p>
          <p className="mt-1 text-sm text-muted">Déposez un protocole de cession : le dossier et toutes ses échéances sont extraits automatiquement.</p>
          <div className="mx-auto mt-4 max-w-lg text-left"><PdfDropzone mode="import" title="Déposez le protocole de cession (PDF)" /></div>
          <div className="mt-4 flex justify-center gap-2">
            <Link href="/dossiers/nouveau" className="btn-secondary">Saisie manuelle</Link>
            <form action={createDemo}>
              <SubmitButton className="btn-secondary" pendingText="Création…">Charger un dossier de démonstration</SubmitButton>
            </form>
          </div>
        </div>
      )}

      {(overdue.length > 0 || upcoming.length > 0) && (
        <section className="card p-0">
          <h2 className="h2 px-5 pt-5">Échéances : retards et 90 prochains jours</h2>
          <table className="tbl mt-3">
            <thead>
              <tr><th>Échéance</th><th>Dossier</th><th>Obligation</th><th>Montant</th><th>Statut</th></tr>
            </thead>
            <tbody>
              {[...overdue, ...upcoming].map(({ o }) => (
                <tr key={o.id}>
                  <td className="whitespace-nowrap"><DueBadge dueDate={o.dueDate} status={o.status} /></td>
                  <td><Link className="link" href={`/dossiers/${o.dossierId}`}>{dossierName.get(o.dossierId)}</Link></td>
                  <td>
                    <Link className="link" href={`/dossiers/${o.dossierId}/obligations/${o.id}`}>{o.title}</Link>
                    <div className="text-xs text-muted">{label(TYPE_LABELS, o.type)}</div>
                  </td>
                  <td className="whitespace-nowrap">{formatEur(o.amountEur)}</td>
                  <td><StatusBadge status={o.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2">Dossiers à risque</h2>
          {risk.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Rien à signaler.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {risk.map(({ d, reasons }) => (
                <li key={d.id} className="rounded-lg border border-line p-3">
                  <Link href={`/dossiers/${d.id}`} className="font-medium link">{d.name}</Link>
                  <ul className="mt-1 list-inside list-disc text-sm text-red-700">
                    {reasons.map((r) => <li key={r}>{r}</li>)}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card">
          <h2 className="h2">Tous les dossiers</h2>
          <ul className="mt-3 divide-y divide-line">
            {dossiers.map(({ d }) => {
              const n = obligations.filter((o) => o.dossierId === d.id && o.validationStatus === "validee").length;
              return (
                <li key={d.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <Link href={`/dossiers/${d.id}`} className="link font-medium">{d.name}</Link>
                    <div className="text-xs text-muted">{d.targetCompany} · {n} obligation(s) suivie(s)</div>
                  </div>
                  {d.status !== "actif" && <span className="text-xs text-muted">clos</span>}
                </li>
              );
            })}
          </ul>
          {dossiers.length > 0 && (
            <form action={createDemo} className="mt-4">
              <SubmitButton className="btn-secondary text-xs" pendingText="Création…">+ Dossier de démonstration</SubmitButton>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: number; sub?: string; tone?: "red" | "amber" }) {
  const color = tone === "red" ? "text-red-700" : tone === "amber" ? "text-amber-700" : "text-ink";
  return (
    <div className="card">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={`mt-1 text-3xl font-semibold ${color}`}>{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}
