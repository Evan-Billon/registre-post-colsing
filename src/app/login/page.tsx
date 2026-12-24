import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { ActionForm, SubmitButton } from "@/components/forms";
import { login } from "@/app/actions/auth";
import { signupAllowed } from "@/lib/env";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <AuthShell title="Connexion" subtitle="Après le closing, ne ratez plus une échéance du protocole.">
      <ActionForm action={login} className="space-y-4">
        <input type="hidden" name="next" value={next ?? ""} />
        <div>
          <label className="lbl">E-mail</label>
          <input name="email" type="email" className="input" required autoComplete="email" />
        </div>
        <div>
          <label className="lbl">Mot de passe</label>
          <input name="password" type="password" className="input" required autoComplete="current-password" />
        </div>
        <SubmitButton className="btn-primary w-full">Se connecter</SubmitButton>
      </ActionForm>
      {signupAllowed() && (
        <p className="mt-4 text-center text-sm text-muted">
          Pas encore de compte ? <Link href="/inscription" className="link">Créer un espace cabinet</Link>
        </p>
      )}
    </AuthShell>
  );
}
