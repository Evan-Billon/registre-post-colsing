import "server-only";
import type { DB } from "./db";
import { schema } from "./db";

/**
 * Envoie un e-mail via Resend si RESEND_API_KEY est défini, et le journalise
 * toujours dans la table `emails` (preuve des notifications envoyées).
 */
export async function sendEmail(
  db: DB,
  msg: { to: string; subject: string; text: string; dossierId?: string | null },
) {
  let status = "journalise";
  let providerId: string | null = null;
  let error: string | null = null;
  const apiKey = process.env.RESEND_API_KEY;
  if (apiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "Registre post-closing <onboarding@resend.dev>",
          to: [msg.to],
          subject: msg.subject,
          text: msg.text,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (res.ok) {
        status = "envoye";
        providerId = body.id ?? null;
      } else {
        status = "erreur";
        error = body.message ?? `HTTP ${res.status}`;
      }
    } catch (e) {
      status = "erreur";
      error = e instanceof Error ? e.message : String(e);
    }
  } else {
    console.log(`[e-mail journalisé] à ${msg.to} : ${msg.subject}`);
  }
  const [row] = await db
    .insert(schema.emails)
    .values({
      dossierId: msg.dossierId ?? null,
      toEmail: msg.to,
      subject: msg.subject,
      bodyText: msg.text,
      status,
      providerId,
      error,
    })
    .returning();
  return row;
}
