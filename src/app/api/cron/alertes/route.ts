import { getDb } from "@/lib/db";
import { runAlerts } from "@/lib/alerts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Appelé chaque jour par Vercel Cron (voir vercel.json), avec Authorization: Bearer CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Non autorisé" }, { status: 401 });
  }
  const db = await getDb();
  const result = await runAlerts(db);
  console.log("Alertes", result);
  return Response.json(result);
}
