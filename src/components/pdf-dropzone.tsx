"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DOCUMENT_KINDS, DOCUMENT_KIND_LABELS } from "@/lib/labels";

type Props =
  | { mode: "import"; title?: string; hint?: string }
  | { mode: "upload"; dossierId: string; title?: string; hint?: string; withKind?: boolean };

/**
 * Dépôt d'un document par glisser-déposer : l'envoi lance directement l'extraction.
 * mode « import » : crée un nouveau dossier à partir du protocole.
 * mode « upload » : ajoute le document à un dossier existant.
 */
export function PdfDropzone(props: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState("protocole");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!busy) return;
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  async function send(file: File) {
    setError(null);
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) {
      setError("Formats acceptés : PDF, DOCX, TXT.");
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    const isProof = props.mode === "upload" && kind === "preuve";
    if (props.mode === "upload") fd.append("kind", kind);
    setBusy(file.name);
    try {
      const url = props.mode === "import" ? "/api/dossiers/import" : `/api/dossiers/${props.dossierId}/documents`;
      const res = await fetch(url, { method: "POST", body: fd });
      if (res.status === 413) throw new Error("Fichier trop volumineux pour l'hébergement (4,5 Mo max. sur Vercel). Compressez le PDF ou retirez les annexes.");
      const body = (await res.json().catch(() => ({}))) as { error?: string; dossierId?: string };
      if (!res.ok) throw new Error(body.error ?? `Erreur ${res.status}`);
      if (body.error) setError(body.error);
      const target =
        props.mode === "import"
          ? `/dossiers/${body.dossierId}`
          : isProof
            ? `/dossiers/${props.dossierId}/documents`
            : `/dossiers/${props.dossierId}`;
      router.push(target);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const willExtract = props.mode === "import" || kind !== "preuve";

  return (
    <div className="space-y-3">
      {props.mode === "upload" && props.withKind && (
        <div>
          <label className="lbl">Type de document</label>
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value)} disabled={!!busy}>
            {DOCUMENT_KINDS.map((k) => (
              <option key={k} value={k}>{DOCUMENT_KIND_LABELS[k]}</option>
            ))}
          </select>
        </div>
      )}
      <div
        role="button"
        tabIndex={0}
        onClick={() => !busy && input.current?.click()}
        onKeyDown={(e) => e.key === "Enter" && !busy && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files[0];
          if (f && !busy) send(f);
        }}
        className={`flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition ${
          drag ? "border-brand bg-brand/5" : "border-slate-300 bg-white hover:border-brand hover:bg-slate-50"
        } ${busy ? "cursor-wait opacity-90" : ""}`}
      >
        {busy ? (
          <>
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-brand border-t-transparent" />
            <p className="mt-3 text-sm font-medium">{willExtract ? "Lecture du document et extraction des clauses…" : "Chiffrement et dépôt…"}</p>
            <p className="mt-1 text-xs text-muted">
              {busy} · {elapsed} s{willExtract && elapsed > 10 ? " · un long protocole peut prendre 1 à 3 minutes" : ""}
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium">{props.title ?? "Déposez le protocole ici"}</p>
            <p className="mt-1 text-xs text-muted">{props.hint ?? "PDF, DOCX ou TXT · glisser-déposer ou cliquer"}</p>
          </>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept=".pdf,.docx,.txt,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) send(f);
        }}
      />
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
