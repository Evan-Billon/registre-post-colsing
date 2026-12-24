import { CLOSED_STATUSES, STATUS_LABELS, type ObligationStatus } from "@/lib/labels";
import { daysBetween, formatDate, relativeDays, todayISO } from "@/lib/dates";

const STATUS_STYLES: Record<ObligationStatus, string> = {
  a_venir: "bg-slate-100 text-slate-700",
  en_cours: "bg-sky-100 text-sky-800",
  notifiee: "bg-indigo-100 text-indigo-800",
  contestee: "bg-orange-100 text-orange-800",
  soldee: "bg-emerald-100 text-emerald-800",
  expiree: "bg-zinc-200 text-zinc-600",
};

export function StatusBadge({ status }: { status: string }) {
  const s = status as ObligationStatus;
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[s] ?? "bg-slate-100"}`}>
      {STATUS_LABELS[s] ?? status}
    </span>
  );
}

export function DueBadge({ dueDate, status }: { dueDate: string | null; status: string }) {
  if (!dueDate) return <span className="text-muted">—</span>;
  const days = daysBetween(todayISO(), dueDate);
  const closed = CLOSED_STATUSES.includes(status as ObligationStatus);
  let tone = "text-ink";
  if (!closed) {
    if (days < 0) tone = "text-red-700 font-semibold";
    else if (days <= 7) tone = "text-red-600 font-medium";
    else if (days <= 30) tone = "text-amber-700 font-medium";
  }
  return (
    <span className={tone}>
      {formatDate(dueDate)}
      {!closed && <span className="ml-1.5 text-xs font-normal text-muted">({days < 0 ? `en retard de ${-days} j` : relativeDays(days)})</span>}
    </span>
  );
}

export function ConfidenceBadge({ value }: { value: string | null }) {
  if (!value || value === "saisie") return null;
  const tone = value === "elevee" ? "bg-emerald-50 text-emerald-700" : value === "moyenne" ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700";
  const text = value === "elevee" ? "élevée" : value;
  return <span className={`rounded px-1.5 py-0.5 text-xs ${tone}`}>confiance {text}</span>;
}
