export type FormState = { error?: string; ok?: string } | null;

export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export function optStr(fd: FormData, key: string): string | null {
  return str(fd, key) || null;
}

export function optNum(fd: FormData, key: string): number | null {
  const raw = str(fd, key).replace(/[\s  €]/g, "").replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`Montant invalide : « ${str(fd, key)} ».`);
  return n;
}

export function errorState(e: unknown): FormState {
  // Les redirections Next.js doivent être relancées, pas converties en erreur.
  if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
  return { error: e instanceof Error ? e.message : String(e) };
}
