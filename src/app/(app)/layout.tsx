import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { logout } from "@/app/actions/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
          <Link href="/portefeuille" className="font-semibold text-brand">
            Registre post-closing
          </Link>
          <nav className="flex gap-4 text-sm">
            <Link href="/portefeuille" className="hover:text-brand">Portefeuille</Link>
            <Link href="/dossiers/nouveau" className="hover:text-brand">Nouveau dossier</Link>
            <Link href="/envois" className="hover:text-brand">E-mails envoyés</Link>
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm text-muted">
            <span>{user.name}</span>
            <form action={logout}>
              <button className="link">Déconnexion</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
