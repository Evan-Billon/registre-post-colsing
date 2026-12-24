import "server-only";
import { and, eq, inArray, isNotNull, isNull, lt, notInArray } from "drizzle-orm";
import type { DB } from "./db";
import { schema } from "./db";
import { appendJournal } from "./journal";
import { sendEmail } from "./email";
import { sign } from "./crypto";
import { appUrl } from "./env";
import { daysBetween, formatDate, formatEur, todayISO } from "./dates";
import { ALERT_THRESHOLDS, CLOSED_STATUSES, ROLE_LABELS, TYPE_LABELS, label } from "./labels";

const REMINDER_AFTER_MS = 48 * 3600 * 1000;
/** Au-delà, une échéance dépassée n'est plus alertée (elle reste signalée « en retard » dans l'app). */
const MAX_OVERDUE_DAYS = 30;

/** Seuil d'alerte applicable : le plus proche atteint (J-90, J-30, J-7 ou jour J / dépassé). */
export function applicableThreshold(daysLeft: number): number | null {
  if (daysLeft > ALERT_THRESHOLDS[0] || daysLeft < -MAX_OVERDUE_DAYS) return null;
  let t: number | null = null;
  for (const th of ALERT_THRESHOLDS) if (daysLeft <= th) t = th;
  return t;
}

function thresholdLabel(t: number, daysLeft: number) {
  if (t === 0) return daysLeft < 0 ? `ÉCHÉANCE DÉPASSÉE de ${-daysLeft} j` : "ÉCHÉANCE AUJOURD'HUI";
  return `J-${t}`;
}

function readLink(alertId: string) {
  return `${appUrl()}/api/alertes/${alertId}/lu?s=${sign(alertId)}`;
}

export async function runAlerts(db: DB, now = new Date()) {
  const today = todayISO(now);
  const rows = await db
    .select({ o: schema.obligations, d: schema.dossiers })
    .from(schema.obligations)
    .innerJoin(schema.dossiers, eq(schema.dossiers.id, schema.obligations.dossierId))
    .where(
      and(
        eq(schema.obligations.validationStatus, "validee"),
        isNotNull(schema.obligations.dueDate),
        notInArray(schema.obligations.status, CLOSED_STATUSES),
        eq(schema.dossiers.status, "actif"),
      ),
    );

  let sent = 0;
  let reminders = 0;

  for (const { o, d } of rows) {
    const daysLeft = daysBetween(today, o.dueDate!);
    const threshold = applicableThreshold(daysLeft);
    if (threshold === null) continue;

    const members = await db
      .select({ user: schema.users, role: schema.dossierMembers.role })
      .from(schema.dossierMembers)
      .innerJoin(schema.users, eq(schema.users.id, schema.dossierMembers.userId))
      .where(eq(schema.dossierMembers.dossierId, d.id));
    const roles = o.alertRoles ?? [];
    const recipients = roles.length ? members.filter((m) => roles.includes(m.role)) : members;

    const notified: string[] = [];
    for (const r of recipients) {
      const [alert] = await db
        .insert(schema.alerts)
        .values({ obligationId: o.id, dossierId: d.id, userId: r.user.id, threshold, dueDate: o.dueDate! })
        .onConflictDoNothing()
        .returning();
      if (!alert) continue; // déjà alerté pour ce seuil
      const when = thresholdLabel(threshold, daysLeft);
      await sendEmail(db, {
        dossierId: d.id,
        to: r.user.email,
        subject: `[${when}] ${d.name} : ${o.title}`,
        text: [
          `Bonjour ${r.user.name},`,
          ``,
          `Échéance du dossier « ${d.name} » (${ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role}) :`,
          ``,
          `  ${label(TYPE_LABELS, o.type)} : ${o.title}`,
          `  Échéance : ${formatDate(o.dueDate)} (${when})`,
          o.amountEur != null ? `  Montant : ${formatEur(o.amountEur)}` : null,
          o.responsible ? `  Responsable : ${o.responsible}` : null,
          o.beneficiary ? `  Bénéficiaire : ${o.beneficiary}` : null,
          o.description ? `  Détail : ${o.description}` : null,
          ``,
          `Confirmer la lecture et ouvrir l'obligation :`,
          readLink(alert.id),
          ``,
          `Message envoyé par le registre post-closing. Il ne constitue pas un avis juridique.`,
        ]
          .filter((l) => l !== null)
          .join("\n"),
      });
      notified.push(r.user.email);
      sent++;
    }
    if (notified.length) {
      await appendJournal(db, {
        dossierId: d.id,
        obligationId: o.id,
        actorLabel: "Système d'alertes",
        type: "alerte_envoyee",
        message: `Alerte ${thresholdLabel(threshold, daysLeft)} envoyée pour « ${o.title} » à ${notified.join(", ")}.`,
        data: { threshold, dueDate: o.dueDate, recipients: notified },
      });
    }
  }

  // Relance des alertes J-7 et jour J non lues après 48 h.
  const unread = await db
    .select({ a: schema.alerts, o: schema.obligations, u: schema.users, d: schema.dossiers })
    .from(schema.alerts)
    .innerJoin(schema.obligations, eq(schema.obligations.id, schema.alerts.obligationId))
    .innerJoin(schema.users, eq(schema.users.id, schema.alerts.userId))
    .innerJoin(schema.dossiers, eq(schema.dossiers.id, schema.alerts.dossierId))
    .where(
      and(
        inArray(schema.alerts.threshold, [7, 0]),
        isNull(schema.alerts.readAt),
        isNull(schema.alerts.reminderSentAt),
        lt(schema.alerts.sentAt, new Date(now.getTime() - REMINDER_AFTER_MS)),
        notInArray(schema.obligations.status, CLOSED_STATUSES),
      ),
    );
  for (const { a, o, u, d } of unread) {
    await sendEmail(db, {
      dossierId: d.id,
      to: u.email,
      subject: `[RELANCE] ${d.name} : ${o.title} (échéance ${formatDate(o.dueDate)})`,
      text: [
        `Bonjour ${u.name},`,
        ``,
        `L'alerte envoyée le ${a.sentAt.toLocaleDateString("fr-FR")} n'a pas été lue.`,
        `Échéance : ${formatDate(o.dueDate)} - ${o.title}`,
        ``,
        `Confirmer la lecture : ${readLink(a.id)}`,
      ].join("\n"),
    });
    await db.update(schema.alerts).set({ reminderSentAt: now }).where(eq(schema.alerts.id, a.id));
    await appendJournal(db, {
      dossierId: d.id,
      obligationId: o.id,
      actorLabel: "Système d'alertes",
      type: "relance_envoyee",
      message: `Relance envoyée à ${u.email} (alerte non lue) pour « ${o.title} ».`,
      data: { alertId: a.id },
    });
    reminders++;
  }

  return { today, examined: rows.length, sent, reminders };
}
