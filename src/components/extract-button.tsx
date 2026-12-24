"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function ExtractButton({ documentId, dossierId, done }: { documentId: string; dossierId: string; done: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run() {
    if (done && !confirm("L'extraction a déjà été faite pour ce document. Relancer ajoutera de nouvelles propositions. Continuer ?")) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/documents/${documentId}/extraire`, { method: "POST" });
      const body = (await res.json()) as { count?: number; error?: string };
      if (!res.ok) throw new Error(body.error ?? `Erreur ${res.status}`);
      setMsg({ ok: true, text: `${body.count} clause(s) proposée(s).` });
      router.push(`/dossiers/${dossierId}`);
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button onClick={run} disabled={busy} className="btn-primary text-xs">
        {busy ? "Extraction en cours…" : done ? "Relancer l'extraction" : "Extraire les clauses"}
      </button>
      {msg && <span className={`text-xs ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.text}</span>}
    </div>
  );
}
