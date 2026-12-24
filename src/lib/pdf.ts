import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import type { Dossier, JournalRow } from "./db/schema";
import { formatDate, formatDateTime } from "./dates";

const WIN_ANSI_EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

/** Les polices standard PDF n'encodent que WinAnsi : on remplace le reste. */
function clean(s: string): string {
  return s
    .replace(/→/g, "->")
    .replace(/[   ]/g, " ")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .split("")
    .map((c) => (c.charCodeAt(0) <= 255 || WIN_ANSI_EXTRA.includes(c) ? c : "?"))
    .join("")
    .replace(/[\x00-\x08\x0b-\x1f]/g, " ");
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of clean(text).split("\n")) {
    let line = "";
    for (const word of para.split(" ")) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
      } else {
        if (line) lines.push(line);
        // Mot plus long que la ligne (hash, URL) : on le coupe.
        let w = word;
        while (font.widthOfTextAtSize(w, size) > maxWidth) {
          let i = w.length;
          while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > maxWidth) i--;
          lines.push(w.slice(0, i));
          w = w.slice(i);
        }
        line = w;
      }
    }
    lines.push(line);
  }
  return lines;
}

export async function journalPdf(
  dossier: Dossier,
  rows: JournalRow[],
  integrity: { ok: boolean; count: number; lastHash?: string | null; brokenAt?: number },
  exportedBy: string,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Journal de preuve - ${clean(dossier.name)}`);
  pdf.setCreator("Registre post-closing");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  const W = 595.28;
  const H = 841.89;
  const M = 50;
  const width = W - 2 * M;
  let page = pdf.addPage([W, H]);
  let y = H - M;

  const ensure = (h: number) => {
    if (y - h < M + 20) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };
  const write = (text: string, opts: { f?: PDFFont; size?: number; color?: [number, number, number]; indent?: number; gap?: number } = {}) => {
    const f = opts.f ?? font;
    const size = opts.size ?? 9.5;
    const indent = opts.indent ?? 0;
    for (const line of wrap(text, f, size, width - indent)) {
      ensure(size + 3);
      page.drawText(line, { x: M + indent, y: y - size, size, font: f, color: rgb(...(opts.color ?? [0.09, 0.13, 0.18])) });
      y -= size + 3;
    }
    y -= opts.gap ?? 0;
  };

  write("Journal de preuve", { f: bold, size: 18, gap: 4 });
  write(dossier.name, { f: bold, size: 12, gap: 2 });
  write(
    `Société cédée : ${dossier.targetCompany} - Acquéreur : ${dossier.acquirer} - Cédant : ${dossier.seller} - Closing : ${formatDate(dossier.closingDate)}`,
    { gap: 2 },
  );
  write(`Export du ${formatDateTime(new Date())} (heure de Paris) par ${exportedBy}.`, { gap: 6 });
  write(
    integrity.ok
      ? `Intégrité : chaîne vérifiée sur ${integrity.count} entrée(s). Chaque entrée est scellée par le hash SHA-256 de la précédente ; toute modification ou suppression a posteriori romprait la chaîne. Hash final : ${integrity.lastHash ?? "-"}`
      : `Intégrité : CHAÎNE ROMPUE à l'entrée n° ${integrity.brokenAt}. Le journal a été altéré après coup.`,
    { color: integrity.ok ? [0.05, 0.4, 0.25] : [0.7, 0.1, 0.1], gap: 10 },
  );

  for (const r of rows) {
    ensure(40);
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.85, 0.87, 0.9) });
    y -= 6;
    write(`#${r.seq} - ${formatDateTime(r.createdAt)} - ${r.actorLabel} - ${r.type}`, { f: bold, size: 8.5 });
    write(r.message, { indent: 8 });
    write(`hash ${r.hash}`, { f: mono, size: 6.5, color: [0.45, 0.48, 0.53], indent: 8, gap: 4 });
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawText(clean(`${dossier.name} - journal de preuve - page ${i + 1}/${pages.length}`), {
      x: M,
      y: 25,
      size: 7.5,
      font,
      color: rgb(0.45, 0.48, 0.53),
    });
  });
  return pdf.save();
}
