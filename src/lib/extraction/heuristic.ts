import { addDays, addMonths, isISODate } from "../dates";
import { TYPE_LABELS, type ObligationType } from "../labels";
import type { DossierInfo, ExtractionInput, ExtractionResult, Proposal } from "./types";

// Extraction locale sans IA : repère les clauses par mots-clés et calcule les
// dates explicites ou relatives au closing. Volontairement prudente : tout est
// proposé en confiance « faible » et doit être relu.

const TYPE_PATTERNS: [ObligationType, RegExp][] = [
  ["earn_out", /earn[- ]?out|compl[ée]ment de prix/i],
  ["ajustement_prix", /ajustement (?:du |de )?prix|comptes de r[ée]f[ée]rence|prix d[ée]finitif/i],
  ["sequestre", /s[ée]questre/i],
  ["gap", /garantie d'actif|garantie de passif|\bGAP\b|garantie du c[ée]dant/i],
  ["non_concurrence", /non[- ]concurrence|non[- ]sollicitation/i],
  ["accompagnement", /accompagnement|p[ée]riode de transition|assistance du c[ée]dant/i],
  ["credit_vendeur", /cr[ée]dit[- ]vendeur|paiement diff[ée]r[ée]|[ée]ch[ée]ancier/i],
];

const MONTHS: Record<string, number> = {
  janvier: 1, fevrier: 2, février: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7,
  aout: 8, août: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12, décembre: 12,
};

const WORD_NUMBERS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, douze: 12, quinze: 15, "dix-huit": 18, vingt: 20, "vingt-quatre": 24, trente: 30,
  "trente-six": 36, "quarante-huit": 48, soixante: 60, quatrevingt: 80, "quatre-vingt-dix": 90,
};

const pad = (n: number) => String(n).padStart(2, "0");

function splitParagraphs(text: string): { ref: string | null; body: string }[] {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: { ref: string | null; body: string }[] = [];
  let ref: string | null = null;
  let buf: string[] = [];
  const flush = () => {
    const body = buf.join(" ").replace(/\s+/g, " ").trim();
    if (body.length > 20) out.push({ ref, body });
    buf = [];
  };
  for (const line of lines) {
    const m = line.match(/^\s*((?:article|art\.)\s*[\dIVXL]+(?:\.\d+)*)/i);
    if (m) {
      flush();
      ref = m[1].replace(/\s+/g, " ");
    }
    if (!line.trim()) flush();
    else buf.push(line);
  }
  flush();
  return out;
}

function parseExplicitDate(s: string): string | null {
  const m1 = s.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  if (m1) {
    const iso = `${m1[3]}-${pad(+m1[2])}-${pad(+m1[1])}`;
    if (isISODate(iso)) return iso;
  }
  const m2 = s.match(/\b(1er|\d{1,2})\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)\s+(\d{4})\b/i);
  if (m2) {
    const month = MONTHS[m2[2].toLowerCase()];
    const iso = `${m2[3]}-${pad(month)}-${pad(m2[1] === "1er" ? 1 : +m2[1])}`;
    if (month && isISODate(iso)) return iso;
  }
  return null;
}

function findDates(body: string, closing: string | null): { date: string; rule: string }[] {
  const found: { date: string; rule: string }[] = [];
  for (const m of body.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g)) {
    const iso = `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
    if (isISODate(iso)) found.push({ date: iso, rule: `date explicite « ${m[0]} »` });
  }
  for (const m of body.matchAll(/\b(1er|\d{1,2})\s+(janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)\s+(\d{4})\b/gi)) {
    const day = m[1] === "1er" ? 1 : +m[1];
    const month = MONTHS[m[2].toLowerCase()];
    const iso = `${m[3]}-${pad(month)}-${pad(day)}`;
    if (month && isISODate(iso)) found.push({ date: iso, rule: `date explicite « ${m[0]} »` });
  }
  const anchored = /(compter|suivant|apr[èe]s|post[ée]rieure?)[^.]{0,60}(r[ée]alisation|closing|cession|transfert)/i.test(body);
  if (anchored && closing) {
    const re = /(?:([a-zé-]+)\s*)?\(?(\d{1,3})?\)?\s*(mois|ans?|ann[ée]es?|jours?)\b/gi;
    for (const m of body.matchAll(re)) {
      const n = m[2] ? +m[2] : m[1] ? WORD_NUMBERS[m[1].toLowerCase()] : undefined;
      if (!n) continue;
      const unit = m[3].toLowerCase();
      const date = unit.startsWith("jour")
        ? addDays(closing, n)
        : unit.startsWith("mois")
          ? addMonths(closing, n)
          : addMonths(closing, n * 12);
      found.push({ date, rule: `closing + ${n} ${unit}` });
    }
  }
  const seen = new Set<string>();
  return found.filter((f) => (seen.has(f.date) ? false : (seen.add(f.date), true)));
}

function findAmount(body: string): number | null {
  const m = body.match(/(\d{1,3}(?:[\s.  ]\d{3})+|\d+)(?:,(\d+))?\s*(k€|m€|€|euros?|keur|meur)/i);
  if (!m) return null;
  let n = parseFloat(m[1].replace(/[\s.  ]/g, "") + (m[2] ? `.${m[2]}` : ""));
  const unit = m[3].toLowerCase();
  if (unit.startsWith("k")) n *= 1_000;
  if (unit.startsWith("m")) n *= 1_000_000;
  return Number.isFinite(n) ? n : null;
}

const clean = (v: string | undefined) => v?.replace(/\s+/g, " ").replace(/^[\s:,-]+|[\s,;.-]+$/g, "").trim() || null;

/** Lecture prudente des parties, de la date de closing et du prix. */
export function heuristicDossierInfo(text: string): DossierInfo {
  const flat = text.replace(/\s+/g, " ");
  const closingSentence = flat.match(/(?:date de r[ée]alisation|date de closing|date de cession|date de transfert)[^.]{0,80}/i)?.[0];
  const rawTarget = clean(flat.match(/(?:actions|parts sociales|titres) de la soci[ée]t[ée]\s+([A-ZÀ-Ü][\wÀ-ÿ&' .-]{2,60}?(?:SAS|SARL|SA|SASU|SNC|EURL)\b)/i)?.[1])
    ?? clean(flat.match(/soci[ée]t[ée]\s+([A-ZÀ-Ü][\wÀ-ÿ&' .-]{2,60}?(?:SAS|SARL|SA|SASU|SNC|EURL)\b)/)?.[1]);
  // Raison sociale en capitales : « DUPONT INDUSTRIE SAS » devient « Dupont Industrie SAS ».
  const target = rawTarget && rawTarget === rawTarget.toUpperCase()
    ? rawTarget.replace(/[A-ZÀ-Ü]+/g, (w) => (/^(SAS|SARL|SA|SASU|SNC|EURL)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()))
    : rawTarget;
  const seller = clean(flat.match(/ENTRE\s*:?\s*(.{3,90}?)\s*\((?:ci-apr[èe]s )?(?:le|la|les) [«"]\s*C[ée]dants?/i)?.[1]);
  const acquirer = clean(flat.match(/\bET\s*:?\s*(.{3,90}?)\s*\((?:ci-apr[èe]s )?(?:l'|le |la |les )[«"]?\s*(?:Acqu[ée]reur|Cessionnaire)/i)?.[1]);
  const priceMatch = flat.match(/prix (?:de cession|d'acquisition|global)[^.]{0,60}?(\d{1,3}(?:[\s.\u00a0\u202f]\d{3})+|\d+)(?:,\d+)?\s*(?:€|euros)/i);
  const priceEur = priceMatch ? Number(priceMatch[1].replace(/[\s.\u00a0\u202f]/g, "")) : null;
  return {
    name: target ? `Cession ${target.replace(/\s+(SAS|SARL|SA|SASU|SNC|EURL)$/i, "")}` : null,
    targetCompany: target,
    acquirer,
    seller,
    closingDate: closingSentence ? parseExplicitDate(closingSentence) : null,
    priceEur: Number.isFinite(priceEur) ? priceEur : null,
  };
}

export function heuristicExtract(input: ExtractionInput): ExtractionResult {
  const dossier = heuristicDossierInfo(input.text);
  const closing = input.closingDate ?? dossier.closingDate;
  const out: Proposal[] = [];
  for (const { ref, body } of splitParagraphs(input.text)) {
    const match = TYPE_PATTERNS.find(([, re]) => re.test(body));
    if (!match) continue;
    const [type] = match;
    const dates = findDates(body, closing);
    const amount = findAmount(body);
    const excerpt = body.length > 700 ? `${body.slice(0, 700)}…` : body;
    const base = {
      type,
      description: null,
      responsible: null,
      beneficiary: null,
      amountEur: amount,
      sourceExcerpt: excerpt,
      sourceRef: ref,
      confidence: "faible" as const,
    };
    if (dates.length === 0) {
      out.push({
        ...base,
        title: `${TYPE_LABELS[type]} : échéance à déterminer`,
        dueDate: null,
        dateRule: null,
        pointsToCheck: "Aucune date détectée automatiquement : saisir l'échéance à partir de la clause.",
      });
    }
    for (const d of dates) {
      out.push({
        ...base,
        title: `${TYPE_LABELS[type]} : échéance`,
        dueDate: d.date,
        dateRule: d.rule,
        pointsToCheck: "Extraction heuristique : vérifier la date, le responsable et le bénéficiaire.",
      });
    }
  }
  return { dossier, proposals: out };
}
