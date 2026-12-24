"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function DossierTabs({ id, pending }: { id: string; pending: number }) {
  const path = usePathname();
  const base = `/dossiers/${id}`;
  const tabs = [
    { href: base, label: "Registre", badge: pending },
    { href: `${base}/documents`, label: "Documents" },
    { href: `${base}/membres`, label: "Membres" },
    { href: `${base}/journal`, label: "Journal de preuve" },
  ];
  return (
    <nav className="flex gap-1 border-b border-line">
      {tabs.map((t) => {
        const active = t.href === base ? path === base || path.startsWith(`${base}/obligations`) : path.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${active ? "border-brand font-medium text-brand" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t.label}
            {t.badge ? <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-xs text-amber-800">{t.badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
